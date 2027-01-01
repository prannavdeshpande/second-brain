"""Indexes one piece of content, safely against cancellation and retries."""
import logging
import shutil
import tempfile
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager

from langchain_text_splitters import RecursiveCharacterTextSplitter

from covers import make_cover
from errors import ExtractionError, Superseded, TemporaryError
from extract import Document, extract_file
from url_handler import extract_url

log = logging.getLogger(__name__)

MIN_TO_SUMMARIZE = 300  # characters; a summary of less would only repeat it
splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)


def join_chunks(chunks: list[str]) -> str:
    """Rebuild a text from its chunks, leaving out the part each repeats from the one before."""
    text = ""
    for chunk in chunks:
        limit = min(len(text), len(chunk), splitter._chunk_overlap)
        shared = next((n for n in range(limit, 0, -1) if text.endswith(chunk[:n])), 0)
        # The splitter trims chunks, so a break between two that don't overlap was lost.
        text += chunk[shared:] if shared >= 10 else ("\n\n" if text else "") + chunk
    return text


def _beginning(text: str) -> str:
    """The first lines, for a card. Line breaks stay, because they show what is a list."""
    lines = (" ".join(line.split()) for line in text[:2000].splitlines())
    return "\n".join(line for line in lines if line)[:300]


class Coordinator:
    """Serialises work per content item and rejects attempts that are out of date.

    The API gives every attempt on an item a higher generation number. A newer
    attempt (or a purge) makes older ones stop at their next check, then waits for
    them to let go of the item, so an old attempt can never write after a purge.

    State is in memory, so run this service as a single process. Chroma's
    embedded database requires that anyway.
    """

    MAX_REMEMBERED = 50_000

    def __init__(self):
        self._mutex = threading.Lock()
        self._latest: OrderedDict[str, int] = OrderedDict()
        self._locks: dict[str, list] = {}  # content_id -> [lock, number of holders and waiters]

    @contextmanager
    def attempt(self, content_id: str, generation: int):
        with self._mutex:
            if generation <= self._latest.get(content_id, 0):
                raise Superseded()
            self._latest[content_id] = generation
            self._latest.move_to_end(content_id)
            while len(self._latest) > self.MAX_REMEMBERED:
                self._latest.popitem(last=False)
        def check():
            if self._latest.get(content_id, generation) != generation:
                raise Superseded()

        with self.hold(content_id):
            check()
            yield check

    @contextmanager
    def hold(self, content_id: str):
        """Keep attempts on an item waiting, without making any of them stale."""
        with self._mutex:
            entry = self._locks.setdefault(content_id, [threading.Lock(), 0])
            entry[1] += 1
        try:
            with entry[0]:
                yield
        finally:
            with self._mutex:
                entry[1] -= 1
                if entry[1] == 0:
                    del self._locks[content_id]


class Ingestor:
    def __init__(self, store, storage, ai=None):
        self.ai = ai
        self.store = store
        self.storage = storage
        self.coordinator = Coordinator()
        self.stages: dict[str, str] = {}  # what is being done to an item right now

    def ingest(self, *, user_id, content_id, generation, url=None, path=None, filename=None,
               language=None) -> dict:
        with self.coordinator.attempt(content_id, generation) as check, self._stage(content_id) as stage:
            stage("reading")
            if url:
                content_type, documents = extract_url(url, self.ai)
            else:
                content_type, documents = "file", extract_file(path, filename, self.ai)
            check()
            chunks = self._chunks(documents, url or filename)
            stored = None if url else self.storage.put(path, user_id, content_id, filename)
            stage("indexing")
            self.store.replace(user_id, content_id, chunks, check)
            stage("summarizing")
            return {
                "type": content_type, "s3_path": stored, "chunks": len(chunks),
                "partial": any(d.metadata.get("partial") for d in documents),
                "image": next((d.metadata["image"] for d in documents if d.metadata.get("image")), None),
                "excerpt": None if url else _beginning(documents[0].text),
                "summary": self._summary([d.text for d in documents], language),
            }

    @contextmanager
    def _stage(self, content_id):
        try:
            yield lambda name: self.stages.update({content_id: name})
        finally:
            self.stages.pop(content_id, None)

    def cover(self, *, user_id, content_id, extension) -> bytes | None:
        """A picture of an uploaded file, made the first time it is asked for."""
        if picture := self.storage.cover(user_id, content_id):
            return picture
        # Held, so that a deleted item can't get a cover again.
        with self.coordinator.hold(content_id):
            original = self.storage.open(user_id, content_id)
            if original is None:
                return None
            with tempfile.NamedTemporaryFile() as tmp:
                try:
                    shutil.copyfileobj(original, tmp)
                finally:
                    original.close()
                tmp.flush()
                picture = make_cover(tmp.name, extension)
            if picture:
                self.storage.put_cover(picture, user_id, content_id)
            return picture

    def summarize(self, *, user_id, content_id, language=None, focus="") -> str | None:
        """A new summary of something indexed before. None if there is nothing to summarize."""
        if not self.ai:
            raise TemporaryError("AI summaries need GOOGLE_API_KEY to be configured")
        text = join_chunks([p["text"] for p in self.store.passages(user_id, content_id)])
        return self.ai.summarize(text, language, focus) if len(text) >= MIN_TO_SUMMARIZE else None

    def _summary(self, texts, language) -> str | None:
        text = "\n\n".join(texts)
        if not self.ai or len(text) < MIN_TO_SUMMARIZE:
            return None
        try:
            return self.ai.summarize(text, language) or None
        except (ExtractionError, TemporaryError) as e:  # the item itself is saved and searchable
            log.warning("No summary: %s", e)
            return None

    def catch_up(self, pause=60) -> None:
        """Index everything again that was indexed with another model. Continues after a restart."""
        waiting = self.store.left_behind()
        if waiting:
            log.info("Preparing %d items for the new search model", len(waiting))
        while waiting:
            try:
                with self.coordinator.hold(waiting[-1]):
                    self.store.bring_over(waiting[-1])
                waiting.pop()
                if not waiting:
                    log.info("All items are ready for the new search model")
            except TemporaryError as e:
                log.warning("Waiting to prepare the other %d items: %s", len(waiting), e)
                time.sleep(pause)
            except Exception:
                log.exception("Could not prepare item %s for the new search model", waiting.pop())

    def purge(self, *, user_id, content_id, generation) -> None:
        with self.coordinator.attempt(content_id, generation):
            self.store.delete(content_id)
            self.storage.delete(user_id, content_id)

    @staticmethod
    def _chunks(documents, source) -> list[Document]:
        chunks = [Document(text, {**{k: v for k, v in doc.metadata.items() if k not in ("partial", "image")}, "source": source})
                  for doc in documents for text in splitter.split_text(doc.text)]
        if not chunks:
            raise ExtractionError("No text could be extracted")
        return chunks
