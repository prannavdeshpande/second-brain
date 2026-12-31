"""Vector index. Every chunk carries its owner, and every query is limited to one."""
import logging
import re

import chromadb
from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

log = logging.getLogger(__name__)

BATCH = 64
# A new name: the old "langchain" collection has no owner on its chunks.
LOCAL = "second_brain_v2"
PREFIX = "second_brain_"


class VectorStore:
    """Vectors from different models can't be compared, so each model has its own collection.

    `ai` supplies vectors that work across languages. Without it a small built-in
    model is used, which is made for English.
    """

    def __init__(self, path: str = "./chroma_db", embedding_function=None, ai=None):
        self.ai = ai
        self.client = chromadb.PersistentClient(path=path)
        name = PREFIX + re.sub(r"[^a-z0-9]+", "_", ai.embedding_model.lower()).strip("_") if ai else LOCAL
        own = {"embedding_function": None} if ai else {
            "embedding_function": embedding_function or DefaultEmbeddingFunction()}
        self.collection = self.client.get_or_create_collection(name, metadata={"hnsw:space": "cosine"}, **own)
        self.others = [self.client.get_collection(c.name, embedding_function=None)
                       for c in self.client.list_collections() if c.name.startswith(PREFIX) and c.name != name]

    def _add(self, ids, texts, metadatas) -> None:
        vectors = {"embeddings": self.ai.embed(texts)} if self.ai else {}
        self.collection.add(ids=ids, documents=texts, metadatas=metadatas, **vectors)

    def replace(self, user_id, content_id, chunks, check) -> None:
        """Swap a content item's chunks. `check` raises if the attempt is stale."""
        self.delete(content_id)
        try:
            for start in range(0, len(chunks), BATCH):
                check()
                batch = chunks[start:start + BATCH]
                self._add([f"{content_id}:{start + i}" for i in range(len(batch))], [c.text for c in batch],
                          [{**c.metadata, "user_id": user_id, "content_id": content_id} for c in batch])
            check()
        except BaseException:
            self.delete(content_id)
            raise

    def delete(self, content_id) -> None:
        for collection in (self.collection, *self.others):
            collection.delete(where={"content_id": content_id})

    def left_behind(self) -> list[str]:
        """Items indexed with another model that are not, or not fully, in this one."""
        have = set(self.collection.get(include=[])["ids"])
        missing = {key.rsplit(":", 1)[0]: None
                   for other in self.others for key in other.get(include=[])["ids"] if key not in have}
        return list(missing)

    def bring_over(self, content_id) -> None:
        """Index an item again from the text kept with its old vectors, which stay as they are."""
        have = set(self.collection.get(where={"content_id": content_id}, include=[])["ids"])
        for other in self.others:
            old = other.get(where={"content_id": content_id}, include=["documents", "metadatas"])
            rows = [row for row in zip(old["ids"], old["documents"], old["metadatas"]) if row[0] not in have]
            for start in range(0, len(rows), BATCH):
                self._add(*map(list, zip(*rows[start:start + BATCH])))
            have.update(row[0] for row in rows)

    def passages(self, user_id, content_id) -> list[dict]:
        """Every chunk of one item, in reading order."""
        found = self.collection.get(where={"$and": [{"user_id": user_id}, {"content_id": content_id}]},
                                    include=["documents", "metadatas"])
        rows = sorted(zip(found["ids"], found["documents"], found["metadatas"]),
                      key=lambda row: int(row[0].rsplit(":", 1)[1]))
        return [{"text": text, "score": 1.0, **metadata} for _, text, metadata in rows]

    def query(self, user_id, text, exclude=(), limit=5, content_id=None) -> list[dict]:
        where = {"user_id": user_id}
        if content_id:
            where = {"$and": [where, {"content_id": content_id}]}
        elif exclude:
            where = {"$and": [where, {"content_id": {"$nin": list(exclude)}}]}
        question = {"query_embeddings": self.ai.embed([text], query=True)} if self.ai else {"query_texts": [text]}
        found = self.collection.query(**question, n_results=limit, where=where)
        return [{"text": text_, "score": round(1 - distance, 4), **metadata}
                for text_, metadata, distance in zip(
                    found["documents"][0], found["metadatas"][0], found["distances"][0])]
