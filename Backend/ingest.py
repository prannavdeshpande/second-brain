"""Indexes one piece of content, safely against cancellation and retries."""
import threading
from collections import OrderedDict
from contextlib import contextmanager

from langchain_text_splitters import RecursiveCharacterTextSplitter

from errors import ExtractionError, Superseded
from extract import Document, extract_file
from url_handler import extract_url

splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)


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
            entry = self._locks.setdefault(content_id, [threading.Lock(), 0])
            entry[1] += 1

        def check():
            if self._latest.get(content_id, generation) != generation:
                raise Superseded()

        try:
            with entry[0]:
                check()
                yield check
        finally:
            with self._mutex:
                entry[1] -= 1
                if entry[1] == 0:
                    del self._locks[content_id]


class Ingestor:
    def __init__(self, store, storage):
        self.store = store
        self.storage = storage
        self.coordinator = Coordinator()

    def ingest(self, *, user_id, content_id, generation, url=None, path=None, filename=None) -> dict:
        with self.coordinator.attempt(content_id, generation) as check:
            if url:
                content_type, documents = extract_url(url)
            else:
                content_type, documents = "file", extract_file(path, filename)
            check()
            chunks = self._chunks(documents, url or filename)
            stored = None if url else self.storage.put(path, user_id, content_id, filename)
            self.store.replace(user_id, content_id, chunks, check)
            return {"type": content_type, "s3_path": stored, "chunks": len(chunks)}

    def purge(self, *, user_id, content_id, generation) -> None:
        with self.coordinator.attempt(content_id, generation):
            self.store.delete(content_id)
            self.storage.delete(user_id, content_id)

    @staticmethod
    def _chunks(documents, source) -> list[Document]:
        chunks = [Document(text, {**doc.metadata, "source": source})
                  for doc in documents for text in splitter.split_text(doc.text)]
        if not chunks:
            raise ExtractionError("No text could be extracted")
        return chunks
