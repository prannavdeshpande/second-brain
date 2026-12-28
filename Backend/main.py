"""Second Brain ML service: indexing, retrieval and answers.

Internal only. The Express API is its sole client and authenticates with
ML_API_KEY; run it as a single process (see ingest.Coordinator).
"""
import hmac
import logging
import os
import shutil
import tempfile
from typing import Annotated

import uvicorn
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Path, Query, UploadFile
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from answer import NO_RESULTS, answerer_from_env
from errors import ExtractionError, Superseded, TemporaryError
from ingest import Ingestor
from storage import storage_from_env
from store import VectorStore

log = logging.getLogger(__name__)

ID = r"^[A-Za-z0-9_-]{1,64}$"
PathId = Annotated[str, Path(pattern=ID)]


class QueryRequest(BaseModel):
    user_id: str = Field(pattern=ID)
    query: str = Field(min_length=1, max_length=2000)
    exclude_content_ids: list[str] = []


def create_app(store=None, storage=None, answerer=None, api_key=None) -> FastAPI:
    load_dotenv()
    api_key = api_key or os.getenv("ML_API_KEY")
    if not api_key:
        raise RuntimeError("ML_API_KEY must be set (use the same value as the Express API)")
    store = store or VectorStore(os.getenv("CHROMA_DIR", "./chroma_db"))
    storage = storage or storage_from_env()
    answerer = answerer or answerer_from_env()
    ingestor = Ingestor(store, storage)

    def authenticate(x_api_key: Annotated[str, Header()] = ""):
        if not hmac.compare_digest(x_api_key.encode(), api_key.encode()):
            raise HTTPException(401, "Invalid API key")

    app = FastAPI(title="Second Brain ML service", version="3.0.0")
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
    ):
        if bool(url) == bool(file):
            raise HTTPException(400, "Provide either a file or a URL")
        target = dict(user_id=user_id, content_id=content_id, generation=generation)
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

    @app.post("/query", dependencies=private)
    def query(request: QueryRequest):
        excerpts = store.query(request.user_id, request.query, request.exclude_content_ids)
        if not excerpts:
            return {"answer": NO_RESULTS, "sources": []}
        return {
            "answer": answerer(request.query, excerpts),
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
