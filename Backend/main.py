"""Second Brain ML service: indexing, retrieval and answers.

Internal only. The Express API is its sole client and authenticates with
ML_API_KEY; run it as a single process (see ingest.Coordinator).
"""
import hmac
import logging
import os
import shutil
import tempfile
import threading
from contextlib import asynccontextmanager
from typing import Annotated

import uvicorn
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Path, Query, UploadFile
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from answer import NO_RESULTS, Answerer
from errors import ExtractionError, Superseded, TemporaryError
from gemini import gemini_from_env
from ingest import Ingestor, join_chunks
from storage import storage_from_env
from store import VectorStore
from url_handler import preview_url

log = logging.getLogger(__name__)

# About 100,000 characters: enough to read most items whole.
MAX_PASSAGES = 120

ID = r"^[A-Za-z0-9_-]{1,64}$"
# Written into the prompt, so only letters, spaces and brackets, as in "Chinese (Traditional)".
LANGUAGE = r"^[A-Za-z() ,-]{2,60}$"
PathId = Annotated[str, Path(pattern=ID)]


class Turn(BaseModel):
    question: str = Field(max_length=2000)
    answer: str = Field(max_length=20000)


class QueryRequest(BaseModel):
    user_id: str = Field(pattern=ID)
    query: str = Field(min_length=1, max_length=2000)
    exclude_content_ids: list[str] = []
    language: str | None = Field(default=None, pattern=LANGUAGE)
    content_id: str | None = Field(default=None, pattern=ID)
    history: list[Turn] = Field(default=[], max_length=10)
    # Whether the AI may add what it knows itself. That part is returned separately.
    general: bool = False


class PreviewRequest(BaseModel):
    url: str = Field(max_length=2048, pattern=r"^https?://")


class SummaryRequest(BaseModel):
    language: str | None = Field(default=None, pattern=LANGUAGE)
    focus: str = Field(default="", max_length=5000)


def create_app(store=None, storage=None, answerer=None, api_key=None, ai=None) -> FastAPI:
    load_dotenv()
    api_key = api_key or os.getenv("ML_API_KEY")
    if not api_key:
        raise RuntimeError("ML_API_KEY must be set (use the same value as the Express API)")
    ai = ai or (gemini_from_env() if store is None else None)
    store = store or VectorStore(os.getenv("CHROMA_DIR", "./chroma_db"), ai=ai)
    storage = storage or storage_from_env()
    answerer = answerer or Answerer(ai)
    ingestor = Ingestor(store, storage, ai)

    def authenticate(x_api_key: Annotated[str, Header()] = ""):
        if not hmac.compare_digest(x_api_key.encode(), api_key.encode()):
            raise HTTPException(401, "Invalid API key")

    @asynccontextmanager
    async def lifespan(app):
        # In the background: everything else works meanwhile, though old items can be missing from answers.
        threading.Thread(target=ingestor.catch_up, daemon=True).start()
        yield

    app = FastAPI(title="Second Brain ML service", version="4.0.0", lifespan=lifespan)
    app.state.storage = storage
    private = [Depends(authenticate)]

    def error(status, code):
        def handler(request, exc):
            return JSONResponse({"code": code, "message": str(exc) or code}, status)
        return handler

    app.add_exception_handler(ExtractionError, error(422, "extraction_failed"))
    app.add_exception_handler(Superseded, error(409, "superseded"))
    app.add_exception_handler(TemporaryError, error(503, "temporary"))

    # Handlers are plain functions so FastAPI runs their blocking work in threads.
    @app.post("/ingest", dependencies=private)
    def ingest(
        user_id: Annotated[str, Form(pattern=ID)],
        content_id: Annotated[str, Form(pattern=ID)],
        generation: Annotated[int, Form(ge=1)],
        url: Annotated[str | None, Form(max_length=2048)] = None,
        file: Annotated[UploadFile | None, File()] = None,
        language: Annotated[str | None, Form(pattern=LANGUAGE)] = None,
    ):
        if bool(url) == bool(file):
            raise HTTPException(400, "Provide either a file or a URL")
        target = dict(user_id=user_id, content_id=content_id, generation=generation, language=language)
        if url:
            return ingestor.ingest(**target, url=url)
        with tempfile.NamedTemporaryFile() as tmp:
            shutil.copyfileobj(file.file, tmp)
            tmp.flush()
            return ingestor.ingest(**target, path=tmp.name, filename=file.filename or "file")

    @app.delete("/content/{user_id}/{content_id}", dependencies=private)
    def purge(user_id: PathId, content_id: PathId, generation: Annotated[int, Query(ge=1)]):
        ingestor.purge(user_id=user_id, content_id=content_id, generation=generation)
        return {"deleted": True}

    @app.get("/content/{user_id}/{content_id}/file", dependencies=private)
    def original(user_id: PathId, content_id: PathId):
        body = storage.open(user_id, content_id)
        if body is None:
            raise HTTPException(404, "File not found")

        def stream():
            try:
                while block := body.read(64 * 1024):
                    yield block
            finally:
                body.close()

        return StreamingResponse(stream(), media_type="application/octet-stream")

    @app.get("/content/{user_id}/{content_id}/cover", dependencies=private)
    def cover(user_id: PathId, content_id: PathId, extension: Annotated[str, Query(pattern=r"^[a-z0-9]{1,10}$")]):
        picture = ingestor.cover(user_id=user_id, content_id=content_id, extension=extension)
        if picture is None:
            raise HTTPException(404, "This item has no cover")
        return Response(picture, media_type="image/webp")

    @app.get("/content/{user_id}/{content_id}/stage", dependencies=private)
    def stage(user_id: PathId, content_id: PathId):
        return {"stage": ingestor.stages.get(content_id)}

    @app.post("/preview", dependencies=private)
    def preview(request: PreviewRequest):
        return preview_url(request.url)

    @app.post("/content/{user_id}/{content_id}/summary", dependencies=private)
    def summarize(user_id: PathId, content_id: PathId, request: SummaryRequest):
        return {"summary": ingestor.summarize(user_id=user_id, content_id=content_id,
                                              language=request.language, focus=request.focus)}

    @app.get("/content/{user_id}/{content_id}/text", dependencies=private)
    def text(user_id: PathId, content_id: PathId):
        passages = store.passages(user_id, content_id)
        if not passages:
            raise HTTPException(404, "No text is indexed for this content")
        return {"text": join_chunks([p["text"] for p in passages])}

    @app.post("/query", dependencies=private)
    def query(request: QueryRequest):
        history = [turn.model_dump() for turn in request.history]
        excerpts = store.passages(request.user_id, request.content_id) if request.content_id else []
        # One item: read all of it if it fits, or a summary would miss most of it.
        if not request.content_id or len(excerpts) > MAX_PASSAGES:
            text = answerer.standalone(request.query, history)
            excerpts = store.query(request.user_id, text, request.exclude_content_ids,
                                   limit=MAX_PASSAGES if request.content_id else 5, content_id=request.content_id)
        if not excerpts and not request.general:
            return {"answer": NO_RESULTS, "general": "", "sources": []}
        return {
            **answerer(request.query, excerpts, request.language, history=history, general=request.general),
            "sources": [
                {"index": i, "content_id": e["content_id"], "source": e["source"],
                 "page": e.get("page"), "score": e["score"], "snippet": e["text"][:300]}
                for i, e in enumerate(excerpts, 1)
            ],
        }

    @app.get("/health")
    def health():
        store.collection.count()
        return {"status": "healthy", "answers_configured": getattr(answerer, "configured", True)}

    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    uvicorn.run(create_app(), host=os.getenv("ML_HOST", "127.0.0.1"), port=int(os.getenv("ML_PORT", "8000")))
