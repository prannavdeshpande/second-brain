"""Vector index. Every chunk carries its owner, and every query is limited to one."""
import chromadb
from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

BATCH = 64


class VectorStore:
    def __init__(self, path: str = "./chroma_db", embedding_function=None):
        self.collection = chromadb.PersistentClient(path=path).get_or_create_collection(
            # A new name: the old "langchain" collection has no owner on its chunks.
            "second_brain_v2",
            embedding_function=embedding_function or DefaultEmbeddingFunction(),
            metadata={"hnsw:space": "cosine"},
        )

    def replace(self, user_id, content_id, chunks, check) -> None:
        """Swap a content item's chunks. `check` raises if the attempt is stale."""
        self.delete(content_id)
        try:
            for start in range(0, len(chunks), BATCH):
                check()
                batch = chunks[start:start + BATCH]
                self.collection.add(
                    ids=[f"{content_id}:{start + i}" for i in range(len(batch))],
                    documents=[c.text for c in batch],
                    metadatas=[{**c.metadata, "user_id": user_id, "content_id": content_id}
                               for c in batch],
                )
            check()
        except BaseException:
            self.delete(content_id)
            raise

    def delete(self, content_id) -> None:
        self.collection.delete(where={"content_id": content_id})

    def query(self, user_id, text, exclude=(), limit=5) -> list[dict]:
        where = {"user_id": user_id}
        if exclude:
            where = {"$and": [where, {"content_id": {"$nin": list(exclude)}}]}
        found = self.collection.query(query_texts=[text], n_results=limit, where=where)
        return [{"text": text_, "score": round(1 - distance, 4), **metadata}
                for text_, metadata, distance in zip(
                    found["documents"][0], found["metadatas"][0], found["distances"][0])]
