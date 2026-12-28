import io
import sys
import threading
import time
import zipfile
from pathlib import Path

import pytest
from chromadb import EmbeddingFunction
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[2]))

import extract  # noqa: E402
import ingest  # noqa: E402
import safe_http  # noqa: E402
import url_handler  # noqa: E402
from errors import ExtractionError, TemporaryError  # noqa: E402
from extract import Document  # noqa: E402
from main import create_app  # noqa: E402
from storage import LocalStorage, safe_name  # noqa: E402
from store import VectorStore  # noqa: E402

KEY = {"X-API-Key": "test-key"}


class LetterEmbedding(EmbeddingFunction):
    """Deterministic and offline: a bag of letters."""

    def __init__(self):
        pass

    def __call__(self, input):
        return [[text.lower().count(chr(97 + i)) + 0.01 for i in range(26)] for text in input]


@pytest.fixture
def service(tmp_path):
    store = VectorStore(str(tmp_path / "chroma"), LetterEmbedding())
    app = create_app(store, LocalStorage(str(tmp_path / "files")),
                     lambda q, excerpts: " | ".join(e["text"] for e in excerpts), "test-key")
    with TestClient(app, headers=KEY) as client:
        client.store = store
        client.files = tmp_path / "files"
        yield client


def upload(client, content="hello world", user="u1", cid="c1", generation=1, name="note.txt"):
    return client.post("/ingest", data=dict(user_id=user, content_id=cid, generation=generation),
                       files={"file": (name, content)})


def ask(client, user="u1", **extra):
    return client.post("/query", json={"user_id": user, "query": "hello", **extra}).json()


def test_requires_key(service):
    for headers in ({}, {"X-API-Key": "wrong"}):
        assert service.post("/query", json={}, headers={"X-API-Key": "", **headers}).status_code == 401
    assert service.get("/health", headers={"X-API-Key": ""}).status_code == 200


def test_refuses_to_start_without_key(monkeypatch):
    monkeypatch.setenv("ML_API_KEY", "")
    with pytest.raises(RuntimeError):
        create_app()


def test_file_round_trip(service):
    assert upload(service).json() == {
        "type": "file", "s3_path": "local://originals/u1/c1/note.txt", "chunks": 1}
    result = ask(service)
    assert result["answer"] == "hello world"
    assert result["sources"][0]["content_id"] == "c1"
    assert result["sources"][0]["source"] == "note.txt"
    assert service.get("/content/u1/c1/file").content == b"hello world"


def test_users_are_isolated(service):
    upload(service, "alpha secret", "u1", "c1")
    upload(service, "beta secret", "u2", "c2")
    assert ask(service, "u1")["answer"] == "alpha secret"
    assert ask(service, "u3")["sources"] == []


def test_excluded_content_is_not_used(service):
    upload(service, "first", cid="c1")
    upload(service, "second", cid="c2")
    assert ask(service, exclude_content_ids=["c1"])["answer"] == "second"


def test_same_filename_does_not_collide(service):
    upload(service, "one", "u1", "c1")
    upload(service, "two", "u2", "c2")
    assert service.get("/content/u1/c1/file").content == b"one"


def test_reingest_replaces_and_stale_attempts_are_rejected(service):
    upload(service, "word " * 2000, generation=1)
    assert upload(service, "short", generation=2).json()["chunks"] == 1
    assert service.store.collection.count() == 1
    assert upload(service, "old", generation=1).status_code == 409


def test_purge_removes_everything_and_blocks_late_attempt(service):
    upload(service)
    assert service.delete("/content/u1/c1?generation=3").status_code == 200
    assert service.store.collection.count() == 0
    assert service.get("/content/u1/c1/file").status_code == 404
    assert upload(service, generation=2).status_code == 409


def test_purge_during_ingest_leaves_nothing(service, monkeypatch):
    started, release = threading.Event(), threading.Event()

    def slow(path, filename):
        started.set()
        release.wait(5)
        return [Document("late data")]

    monkeypatch.setattr(ingest, "extract_file", slow)
    codes = {}
    first = threading.Thread(target=lambda: codes.update(ingest=upload(service).status_code))
    second = threading.Thread(target=lambda: codes.update(
        purge=service.delete("/content/u1/c1?generation=2").status_code))
    first.start()
    assert started.wait(5)
    second.start()
    time.sleep(0.1)
    assert "purge" not in codes  # it waits for the running attempt
    release.set()
    first.join(5)
    second.join(5)
    assert codes == {"ingest": 409, "purge": 200}
    assert service.store.collection.count() == 0
    assert not list(service.files.rglob("*.txt"))


def test_partial_index_is_rolled_back(service, monkeypatch):
    real, calls = service.store.collection.add, []

    def flaky(**kwargs):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("disk full")
        return real(**kwargs)

    monkeypatch.setattr(service.store.collection, "add", flaky)
    with pytest.raises(RuntimeError):
        upload(service, "word " * 20000)
    assert service.store.collection.count() == 0


@pytest.mark.parametrize("name,content", [
    ("empty.txt", " "), ("bad.pdf", "nope"), ("bad.docx", "nope"), ("x.exe", "MZ"), ("bad.png", "nope")])
def test_unusable_files_fail_and_are_not_indexed(service, name, content):
    response = upload(service, content, name=name)
    assert response.status_code == 422 and response.json()["code"] == "extraction_failed"
    assert service.store.collection.count() == 0


def test_docx_that_expands_too_far_is_refused(service, monkeypatch):
    monkeypatch.setattr(extract, "MAX_DOCX_BYTES", 10_000)
    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", "<x>" + "a" * 20_000 + "</x>")
    response = upload(service, packed.getvalue(), name="big.docx")
    assert response.status_code == 422 and "too large" in response.json()["message"]


def test_rejects_bad_ids(service):
    assert upload(service, cid="../../etc").status_code == 422


def test_error_pages_are_not_indexed(service, monkeypatch):
    for exc, status in ((ExtractionError("gone"), 422), (TemporaryError("busy"), 503)):
        def fail(*a, exc=exc, **k):
            raise exc
        monkeypatch.setattr(url_handler, "download", fail)
        r = service.post("/ingest", data=dict(user_id="u1", content_id=f"c{status}", generation=1,
                                              url="https://example.com"))
        assert r.status_code == status
    assert service.store.collection.count() == 0


@pytest.mark.parametrize("filename", ["../../evil.txt", "..\\evil.txt", "/etc/evil.txt"])
def test_filenames_cannot_escape(filename):
    assert safe_name(filename) == "evil.txt"


@pytest.mark.parametrize("url,expected", [
    ("https://netflix.com/title", "url"), ("https://dropbox.com/x", "url"),
    ("https://x.com/a/status/1", "twitter"), ("https://m.youtube.com/watch?v=abcdefghijk", "youtube"),
    ("https://example.com/?next=youtube.com", "url"), ("https://www.instagram.com/p/abc", "instagram")])
def test_platform_detection(url, expected):
    assert url_handler.platform_of(url) == expected


@pytest.mark.parametrize("url", [
    "https://youtu.be/abcdefghijk?t=3", "https://youtube.com/shorts/abcdefghijk",
    "https://www.youtube.com/watch?t=1&v=abcdefghijk"])
def test_youtube_ids(url):
    assert url_handler.youtube_id(url) == "abcdefghijk"


def test_twitter_thread(monkeypatch):
    tweet = {"__typename": "Tweet", "legacy": {"full_text": "hi"}, "core": None}
    entry = {"content": {"itemContent": {"tweet_results": {"result": tweet}}}}
    monkeypatch.setattr(url_handler, "_rapidapi", lambda *a: {"data": {
        "threaded_conversation_with_injections_v2": {
            "instructions": [{"type": "TimelineAddEntries", "entries": [entry, {}]}]}}})
    kind, documents = url_handler.extract_url("https://x.com/a/status/1")
    assert kind == "twitter" and "Post: hi" in documents[0].text


@pytest.mark.parametrize("address,public", [
    ("8.8.8.8", True), ("127.0.0.1", False), ("10.0.0.1", False), ("169.254.169.254", False),
    ("100.64.0.1", False), ("0.0.0.0", False), ("224.0.0.1", False), ("::1", False),
    ("::ffff:127.0.0.1", False), ("64:ff9b::7f00:1", False), ("2002:7f00:1::", False),
    ("fe80::1%eth0", False), ("2606:4700:4700::1111", True)])
def test_address_classification(address, public):
    assert safe_http.is_public_address(address) is public


@pytest.fixture
def web():
    from http.server import BaseHTTPRequestHandler, HTTPServer

    class Handler(BaseHTTPRequestHandler):
        hits = []

        def do_GET(self):
            self.hits.append(self.path)
            self.send_response(500 if self.path == "/500" else 200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<html><nav>menu</nav><p>Real page text</p></html>")

        def log_message(self, *a):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://localhost:{server.server_port}", Handler.hits
    server.shutdown()


def test_private_urls_never_receive_a_request(web):
    url, hits = web
    with pytest.raises(ExtractionError, match="private network"):
        url_handler.extract_url(url)
    assert hits == []


def test_web_page_extraction(web, monkeypatch):
    url, _ = web
    monkeypatch.setattr(safe_http, "is_public_address", lambda a: True)
    kind, documents = url_handler.extract_url(url)
    assert kind == "url" and documents[0].text == "Real page text"
    with pytest.raises(TemporaryError):
        url_handler.extract_url(url + "/500")
    monkeypatch.setattr(url_handler, "MAX_PAGE_BYTES", 10)
    with pytest.raises(ExtractionError, match="too large"):
        url_handler.extract_url(url)


def test_s3_storage(tmp_path):
    from io import BytesIO

    from storage import S3Storage

    class FakeS3:
        objects = {"originals/u1/c10/other.txt": b"other"}

        def upload_file(self, path, bucket, key):
            self.objects[key] = Path(path).read_bytes()

        def list_objects_v2(self, Bucket, Prefix):
            keys = [k for k in self.objects if k.startswith(Prefix)]
            return {"Contents": [{"Key": k} for k in keys]} if keys else {}

        def get_object(self, Bucket, Key):
            return {"Body": BytesIO(self.objects[Key])}

        def delete_object(self, Bucket, Key):
            del self.objects[Key]

    source = tmp_path / "upload"
    source.write_bytes(b"data")
    storage = S3Storage("bucket", FakeS3())
    assert storage.put(source, "u1", "c1", "a.txt") == "s3://bucket/originals/u1/c1/a.txt"
    assert storage.open("u1", "c1").read() == b"data"
    storage.delete("u1", "c1")
    assert storage.open("u1", "c1") is None
    assert storage.open("u1", "c10") is not None


def test_gemini_request(monkeypatch):
    from google import genai

    from answer import GeminiAnswerer

    sent = {}

    def generate(self, *, model, contents, config):
        genai.types.GenerateContentConfig.model_validate(config)
        sent.update(model=model, contents=contents)
        return genai.types.GenerateContentResponse(candidates=[{"content": {"parts": [{"text": "Yes [1]"}]}}])

    monkeypatch.setattr(genai.models.Models, "generate_content", generate)
    answerer = GeminiAnswerer("key", "some-model")
    assert answerer("Why?", [{"text": "Because", "source": "a.txt"}]) == "Yes [1]"
    assert sent["model"] == "some-model" and "[1] (a.txt)\nBecause" in sent["contents"]
    with pytest.raises(TemporaryError, match="GOOGLE_API_KEY"):
        GeminiAnswerer(None, "m")("Why?", [])
