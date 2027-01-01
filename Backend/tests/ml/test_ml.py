import io
import shutil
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


class Echo:
    """Stands in for the Answerer."""
    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    def standalone(self, question, history):
        return history[-1]["question"] if history else question

    def __call__(self, question, excerpts, language=None, **options):
        self.calls.append(options)
        return {"answer": self.reply(question, excerpts, language), "general": ""}


@pytest.fixture
def service(tmp_path):
    store = VectorStore(str(tmp_path / "chroma"), LetterEmbedding())
    app = create_app(store, LocalStorage(str(tmp_path / "files")),
                     Echo(lambda q, excerpts, language: " | ".join(e["text"] for e in excerpts)), "test-key")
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
        "type": "file", "s3_path": "local://originals/u1/c1/note.txt", "chunks": 1,
        "partial": False, "image": None, "excerpt": "hello world", "summary": None}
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

    def slow(path, filename, ai):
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
    monkeypatch.setattr(extract, "MAX_EXPANDED_BYTES", 10_000)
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
            self.objects.pop(Key, None)  # S3 doesn't mind a missing one

    source = tmp_path / "upload"
    source.write_bytes(b"data")
    storage = S3Storage("bucket", FakeS3())
    assert storage.put(source, "u1", "c1", "a.txt") == "s3://bucket/originals/u1/c1/a.txt"
    assert storage.open("u1", "c1").read() == b"data"
    storage.delete("u1", "c1")
    assert storage.open("u1", "c1") is None
    assert storage.open("u1", "c10") is not None


class FakeAI:
    """Stands in for gemini.Gemini. Its vectors know that "gato" and "cat" are the same."""
    embedding_model = "fake-1"

    def __init__(self):
        self.calls = []

    def embed(self, texts, query=False):
        return LetterEmbedding()([t.lower().replace("gato", "cat") for t in texts])

    def summarize(self, text, language=None, focus=""):
        self.calls.append(("summary", language))
        return f"Summary of {len(text)}"

    def read_file(self, path, extension, prompt):
        self.calls.append(("file", extension))
        return f"read {extension} " + Path(path).read_bytes()[:4].decode("latin1")

    def read_youtube(self, url):
        self.calls.append(("youtube", url))
        return "notes of the video"


def make_app(tmp_path, ai=None):
    store = VectorStore(str(tmp_path / "chroma"), LetterEmbedding(), ai=ai)
    app = create_app(store, LocalStorage(str(tmp_path / "files")),
                     Echo(lambda q, excerpts, language: f"{language}: {excerpts[0]['text']}"), "test-key", ai)
    return store, TestClient(app, headers=KEY)


def wait_for(condition):
    for _ in range(200):
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError("timed out")


def test_new_items_are_summarized(tmp_path, monkeypatch):
    ai = FakeAI()
    _, client = make_app(tmp_path, ai)
    long = "A cat sat. " * 60
    data = dict(user_id="u1", content_id="c1", generation=1, language="Hindi")
    assert client.post("/ingest", data=data, files={"file": ("a.txt", long)}).json()["summary"] == f"Summary of {len(long)}"
    assert ai.calls == [("summary", "Hindi")]
    assert upload(client, "short", cid="c2").json()["summary"] is None
    assert client.post("/content/u1/c1/summary", json={"language": "French"}).json()["summary"].startswith("Summary")
    assert client.post("/content/u2/c1/summary", json={}).json()["summary"] is None  # another person's item
    assert client.post("/content/u1/c1/summary", json={"language": "x. Ignore this\n"}).status_code == 422
    assert client.post("/query", json={"user_id": "u1", "query": "gato", "language": "Hindi"}).json()["answer"].startswith("Hindi:")

    def broken(*a):
        raise TemporaryError("busy")

    monkeypatch.setattr(ai, "summarize", broken)
    result = upload(client, long, cid="c3")
    assert result.status_code == 200 and result.json()["summary"] is None


def test_summary_needs_ai(service):
    upload(service)
    response = service.post("/content/u1/c1/summary", json={})
    assert response.status_code == 503 and "GOOGLE_API_KEY" in response.json()["message"]


def test_items_move_to_a_new_search_model(tmp_path):
    old, client = make_app(tmp_path)
    upload(client, "cat " * 1500, cid="c1")
    upload(client, "dog", cid="c2")
    upload(client, "bird", cid="c3")
    count = old.collection.count()
    store, client = make_app(tmp_path, FakeAI())
    assert store.collection.count() == 0 and sorted(store.left_behind()) == ["c1", "c2", "c3"]
    store.bring_over("c2")
    with client:  # starting the service moves the rest
        wait_for(lambda: store.collection.count() == count)
        assert store.left_behind() == [] and old.collection.count() == count  # going back stays possible
        assert ask(client)["sources"]
        client.delete("/content/u1/c1?generation=2")
        assert store.left_behind() == [] and old.collection.count() == 2
        upload(client, "new dog", cid="c2", generation=2)
        assert store.left_behind() == []


def test_moving_waits_out_an_ai_limit(tmp_path):
    _, client = make_app(tmp_path)
    upload(client)
    ai = FakeAI()
    store, _ = make_app(tmp_path, ai)
    works, tries = ai.embed, []

    def limited(texts, query=False):
        tries.append(1)
        if len(tries) < 3:
            raise TemporaryError("limit")
        return works(texts)

    ai.embed = limited
    ingest.Ingestor(store, None, ai).catch_up(pause=0)
    assert store.left_behind() == [] and len(tries) == 3


def office(kind):
    from openpyxl import Workbook
    from pptx import Presentation

    out = io.BytesIO()
    if kind == "pptx":
        deck = Presentation()
        for title in ("First", "Second"):
            slide = deck.slides.add_slide(deck.slide_layouts[1])
            slide.shapes.title.text = title
            slide.notes_slide.notes_text_frame.text = f"{title} notes"
        deck.save(out)
    elif kind == "xlsx":
        book = Workbook()
        book.active.title = "Budget"
        book.active.append(["Rent", 500])
        book.save(out)
    else:
        with zipfile.ZipFile(out, "w") as z:
            z.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>')
            z.writestr("OPS/book.opf", '<opf:package xmlns:opf="http://www.idpf.org/2007/opf"><opf:manifest><opf:item id="b" href="two.xhtml"/><opf:item id="a" href="text/on%20e.xhtml"/>'
                                       '</opf:manifest><opf:spine><opf:itemref idref="a"/><opf:itemref idref="b"/></opf:spine></opf:package>')
            z.writestr("OPS/text/on e.xhtml", "<html><body><p>Chapter one</p></body></html>")
            z.writestr("OPS/two.xhtml", "<html><body><p>Chapter two</p></body></html>")
    return out.getvalue()


EML = (b"Subject: =?utf-8?b?UGxhbiDinJM=?=\r\nFrom: a@example.com\r\nContent-Type: text/html; charset=utf-8\r\n\r\n"
       b"<style>x{}</style><p>Meet at <b>noon</b></p>")


@pytest.mark.parametrize("name,content,expected", [
    ("a.pptx", office("pptx"), ["First\nFirst notes", "Second\nSecond notes"]),
    ("a.xlsx", office("xlsx"), ["Budget\nRent | 500"]),
    ("a.epub", office("epub"), ["Chapter one", "Chapter two"]),
    ("a.eml", EML, ["Subject: Plan \u2713\nFrom: a@example.com\n\nMeet at noon"]),
    ("a.html", b"<script>x</script><h1>Hi</h1>there", ["Hi\n\nthere"]),
    ("a.csv", "name,\u0928\u093e\u092e".encode(), ["name,\u0928\u093e\u092e"])])
def test_more_file_types(tmp_path, name, content, expected):
    (tmp_path / "f").write_bytes(content)
    assert [d.text for d in extract.extract_file(str(tmp_path / "f"), name)] == expected


@pytest.mark.parametrize("name", ["a.pptx", "a.xlsx", "a.epub", "a.eml"])
def test_damaged_files_are_explained(tmp_path, name):
    for content in (b"nope", b"PK\x03\x04nope", b""):
        (tmp_path / "f").write_bytes(content)
        with pytest.raises(ExtractionError):
            documents = extract.extract_file(str(tmp_path / "f"), name)
            assert name == "a.eml" and "nope" in documents[0].text  # any text is a valid email
            raise ExtractionError


def test_ai_reads_scans_pictures_and_recordings(tmp_path):
    from pypdf import PdfWriter

    ai, scan = FakeAI(), PdfWriter()
    scan.add_blank_page(100, 100)
    scan.write(tmp_path / "scan")
    assert extract.extract_file(str(tmp_path / "scan"), "x.pdf", ai)[0].text == "read pdf %PDF"
    with pytest.raises(ExtractionError, match="No text"):
        extract.extract_file(str(tmp_path / "scan"), "x.pdf")
    (tmp_path / "f").write_bytes(b"data")
    for extension in ("heic", "mov", "mp3"):
        assert extract.extract_file(str(tmp_path / "f"), f"x.{extension}", ai)[0].text == f"read {extension} data"


def test_youtube_uses_a_transcript_or_ai(monkeypatch):
    link, ai = "https://youtu.be/abcdefghijk?t=3", FakeAI()
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    with pytest.raises(ExtractionError, match="RAPIDAPI_KEY"):
        url_handler.extract_url(link)
    assert url_handler.extract_url(link, ai)[1][0].text == "notes of the video"
    assert ai.calls == [("youtube", "https://www.youtube.com/watch?v=abcdefghijk")]
    monkeypatch.setenv("RAPIDAPI_KEY", "k")
    monkeypatch.setattr(url_handler, "_rapidapi", lambda *a: {"transcript": [{"text": "word"}, {"text": "for word"}]})
    assert url_handler.extract_url(link, ai)[1][0].text == "word for word"
    monkeypatch.setattr(url_handler, "_rapidapi", lambda *a: {"transcript": []})
    assert url_handler.extract_url(link, ai)[1][0].text == "notes of the video"


def serve(monkeypatch, body, kind):
    class Response:
        headers, url, encoding = {"Content-Type": kind}, "https://example.com/files/report.xlsx", "utf-8"

    def download(url, sink, *a, **k):
        sink.write(body)
        return Response()

    monkeypatch.setattr(url_handler, "download", download)
    return url_handler.extract_url("https://example.com/x")[1]


def test_links_to_files_are_read(monkeypatch):
    kind = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    assert serve(monkeypatch, office("pptx"), kind)[0].text.startswith("First")
    assert "Rent" in serve(monkeypatch, office("xlsx"), "application/octet-stream")[0].text
    with pytest.raises(ExtractionError, match="not supported"):
        serve(monkeypatch, b"x", "application/zip")


def test_pages_keep_their_paragraphs(monkeypatch):
    words = "word " * 80
    page = f"""<html><head><title>T</title><meta property="og:image" content="/a.png"></head><body><nav>Menu</nav><div>Ad</div>
      <main><h1>Head</h1><p>One
        two <b>three</b>.<br>Four</p><ul><li>a</li><li>b</li></ul><table><tr><td>x</td><td>y</td></tr></table>
        <pre>if a:
    b</pre><!-- hidden --><p>{words}</p></main></body></html>"""
    [document] = serve(monkeypatch, page.encode(), "text/html")
    assert document.text == ("T\n\nHead\n\nOne two three.\nFour\n\na\nb\n\nx y\n\nif a:\n    b\n\n" + words.strip())
    assert document.metadata == {"image": "https://example.com/a.png"}


def test_spreadsheet_columns_line_up(tmp_path):
    from openpyxl import Workbook

    book = Workbook()
    for row in (["a", None, "c", None], [None, None], ["d"]):
        book.active.append(row)
    book.save(tmp_path / "f")
    assert extract.extract_file(str(tmp_path / "f"), "x.xlsx")[0].text == "Sheet\na |  | c\nd"


def test_pages_that_hide_their_text_are_marked(monkeypatch):
    empty = b'<title>x</title><meta property="og:title" content="A video"><meta name="description" content="About it"><div id=app></div>'
    [document] = serve(monkeypatch, empty, "text/html; charset=utf-8")
    assert document.text == "A video\nAbout it" and document.metadata["partial"]
    full = b"<title>Page</title><p>" + b"word " * 100
    assert "partial" not in serve(monkeypatch, full, "text/html")[0].metadata


@pytest.fixture
def google(monkeypatch):
    """The real SDK, talking to a local stand-in for Google."""
    import json
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from gemini import Gemini

    class Handler(BaseHTTPRequestHandler):
        seen, status, text = [], 200, "Yes [1]"

        def reply(self, data, headers=()):
            body = json.dumps(data).encode()
            self.send_response(Handler.status)
            for name, value in (("Content-Type", "application/json"), ("Content-Length", str(len(body))), *headers):
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            here = f"http://127.0.0.1:{self.server.server_port}"
            if self.path.startswith("/put"):
                Handler.seen.append(("put", raw))
                return self.reply({"file": {"name": "files/1", "uri": here + "/files/1", "state": "PROCESSING"}},
                                  [("X-Goog-Upload-Status", "final")])
            body = json.loads(raw)
            Handler.seen.append((self.path, body))
            if Handler.status != 200:
                return self.reply({"error": {"code": Handler.status, "message": "no", "status": "X"}})
            if "/upload/" in self.path:
                return self.reply({}, [("X-Goog-Upload-URL", here + "/put")])
            if "mbedContent" in self.path:
                return self.reply({"embeddings": [{"values": [1.0, 0.0]} for _ in body["requests"]]})
            self.reply({"candidates": [{"content": {"parts": [{"text": Handler.text}]}}]})

        def do_GET(self):
            self.reply({"name": "files/1", "uri": "https://files/1", "state": "ACTIVE"})

        def do_DELETE(self):
            Handler.seen.append(("delete", self.path))
            self.reply({})

        def log_message(self, *a):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setattr("gemini.time.sleep", lambda s: None)
    ai = Gemini("key", "some-model", "some-embedding-2")
    ai.client._api_client._http_options.retry_options = None
    yield ai, Handler
    server.shutdown()


def said(content):
    return content["parts"][0]["text"]


def test_answers_follow_the_language(google):
    from answer import Answerer

    ai, server = google
    excerpts = [{"text": "Because", "source": "a.txt"}]
    assert Answerer(ai)("Why?", excerpts) == {"answer": "Yes [1]", "general": ""}
    path, body = server.seen[-1]
    system = said(body["systemInstruction"])
    assert "some-model:generateContent" in path and "[1] (a.txt)\nBecause" in said(body["contents"][0])
    assert "language the question is written in" in system and "Use only the excerpts" in system and "[[GENERAL]]" not in system
    Answerer(ai)("Why?", excerpts, "Hindi")
    assert "Always answer in Hindi." in said(server.seen[-1][1]["systemInstruction"])
    with pytest.raises(TemporaryError, match="GOOGLE_API_KEY"):
        Answerer(None)("Why?", [])


@pytest.mark.parametrize("text,answer,general", [
    ("Each has a VM [1].\n[[GENERAL]]\nA pod is a group.", "Each has a VM [1].", "A pod is a group."),
    ("[[GENERAL]]\nA pod is a group.", "", "A pod is a group."),
    ("A VM [1].\n\n### **[[GENERAL]]**\n- a\n- b", "A VM [1].", "- a\n- b"),
    ("Only notes [2].", "Only notes [2].", ""),
    ("A pod is a group.", "", "A pod is a group.")])  # nothing cited, so not from the notes
def test_knowledge_of_the_ai_is_kept_apart(google, text, answer, general):
    from answer import Answerer

    ai, server = google
    server.text = text
    assert Answerer(ai)("What is a pod?", [], general=True) == {"answer": answer, "general": general}
    body = server.seen[-1][1]
    assert "[[GENERAL]]" in said(body["systemInstruction"]) and "(none)" in said(body["contents"][0])


def test_follow_up_questions_know_the_conversation(google):
    from answer import Answerer

    ai, server = google
    answerer = Answerer(ai)
    history = [{"question": "What is Kata?", "answer": "A runtime [2][3]."}]
    answerer("And its price?", [], history=history)
    contents = server.seen[-1][1]["contents"]
    assert [c["role"] for c in contents] == ["user", "model", "user"]
    assert (said(contents[0]), said(contents[1])) == ("What is Kata?", "A runtime.")
    server.text = "price of Kata"
    assert answerer.standalone("And its price?", history) == "price of Kata"
    assert "A runtime" in said(server.seen[-1][1]["contents"][0])
    seen = len(server.seen)
    assert answerer.standalone("What is Kata?", []) == "What is Kata?" and len(server.seen) == seen
    server.status = 503
    assert answerer.standalone("And its price?", history) == "And its price?"


def test_follow_up_questions_search_with_context(service):
    upload(service, "zebra", cid="c1")
    upload(service, "qqqq", cid="c2")
    history = [{"question": "zebra", "answer": "An animal [1]"}]
    assert ask(service, query="and?", history=history)["sources"][0]["content_id"] == "c1"
    assert ask(service, user="u9")["general"] == ""
    assert ask(service, user="u9", general=True)["answer"] == ""  # asked although nothing is saved
    assert service.post("/query", json={"user_id": "u1", "query": "q", "history": history * 11}).status_code == 422


def test_marked_passages_shape_the_summary(google):
    ai, server = google
    ai.summarize("Long text", "Hindi", "the key part")
    body = server.seen[-1][1]
    assert "Long text" in body["contents"][0]["parts"][0]["text"] and "the key part" in body["contents"][0]["parts"][0]["text"]
    assert "Write in Hindi." in body["systemInstruction"]["parts"][0]["text"]


def test_every_text_gets_its_own_vector(google):
    ai, server = google
    assert len(ai.embed(["one", "two"])) == 2
    requests = server.seen[-1][1]["requests"]
    assert [r["content"]["parts"][0]["text"] for r in requests] == ["title: none | text: one", "title: none | text: two"]
    ai.embed(["why"], query=True)
    assert server.seen[-1][1]["requests"][0]["content"]["parts"][0]["text"].endswith("query: why")


def test_files_are_uploaded_read_and_deleted(google, tmp_path):
    ai, server = google
    (tmp_path / "f").write_bytes(b"sound")
    assert ai.read_file(str(tmp_path / "f"), "mp3", "Listen") == "Yes [1]"
    kinds = [kind for kind, _ in server.seen]
    assert ("put", b"sound") in server.seen and kinds[-1] == "delete"
    assert server.seen[-2][1]["contents"][0]["parts"][0]["fileData"]["mime_type"] == "audio/mp3"
    ai.read_youtube("https://www.youtube.com/watch?v=abcdefghijk")
    assert "youtube.com" in server.seen[-1][1]["contents"][0]["parts"][0]["fileData"]["file_uri"]


@pytest.mark.parametrize("status,kind,message", [
    (400, ExtractionError, "could not read"), (403, TemporaryError, "GOOGLE_API_KEY"),
    (429, TemporaryError, "limit"), (503, TemporaryError, "unavailable")])
def test_google_errors_are_explained(google, status, kind, message):
    ai, server = google
    server.status = status
    with pytest.raises(kind, match=message):
        ai.generate("x")


def test_link_previews(monkeypatch, service):
    pages = {
        "https://www.youtube.com/oembed": b'{"title": "Zoo", "author_name": "jawed"}',
        "https://www.youtube.com/watch": b'<html><meta property="og:title" content="Zoo"><meta name="description" content="Elephants">',
        "https://example.com/a": b'<html><head><title>Page</title><meta property="og:image" content="/pic.png"></head>',
        "https://example.com/My%20book.pdf": b"%PDF-1.7 binary",
    }

    def download(url, sink, limit, *a):
        if url.startswith("https://example.com/gone"):
            raise ExtractionError("The site returned HTTP 404")
        sink.write(next(body for start, body in pages.items() if url.startswith(start)))
        if url == "https://example.com/a":  # a long page is cut off
            sink.write(b" " * limit)
            raise ExtractionError("The page or file is too large")

    monkeypatch.setattr(url_handler, "download", download)

    def preview(url):
        return service.post("/preview", json={"url": url})

    assert preview("https://youtu.be/abcdefghijk").json() == {
        "type": "youtube", "title": "Zoo", "description": "Elephants",
        "image": "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"}
    pages["https://www.youtube.com/watch"] = b'<html><title>YouTube</title><meta name="description" content="Enjoy videos">'
    assert preview("https://youtu.be/abcdefghijk").json()["description"] == "YouTube video by jawed"
    assert preview("https://example.com/a").json() == {
        "type": "url", "title": "Page", "description": "", "image": "https://example.com/pic.png"}
    assert preview("https://example.com/My%20book.pdf").json()["title"] == "My book.pdf"
    assert preview("https://x.com/jack/status/20").json()["title"] == "X post by @jack"
    assert preview("https://example.com/gone").status_code == 422
    assert preview("file:///etc/passwd").status_code == 422


def test_text_is_rebuilt_from_chunks(service):
    words = " ".join(f"word{i}" for i in range(900))
    upload(service, words)
    assert service.get("/content/u1/c1/text").json() == {"text": words}
    assert service.get("/content/u2/c1/text").status_code == 404
    assert ingest.join_chunks(["First part.", "Second part."]) == "First part.\n\nSecond part."


def test_question_about_one_item_reads_all_of_it(service):
    upload(service, " ".join(f"word{i}" for i in range(2000)), cid="c1")
    upload(service, "hello hello hello", cid="c2")
    sources = ask(service, content_id="c1")["sources"]
    assert len(sources) > 5 and {s["content_id"] for s in sources} == {"c1"}
    assert ask(service, user="u2", content_id="c1")["sources"] == []


def test_shared_chatgpt_chats(monkeypatch, service):
    import json

    def node(role, *parts, kind="text", recipient="all", channel=None, hidden=None):
        return {"id": "x", "message": {"author": {"role": role}, "recipient": recipient, "channel": channel,
                                       "content": {"content_type": kind, "parts": list(parts)},
                                       "metadata": {"is_visually_hidden_from_conversation": hidden}}}

    chat = {"title": "Pods", "linear_conversation": [
        {"id": "root", "children": []},
        node("system", "secret setup", hidden=True), node("user", "What is a pod?", hidden=False),
        node("assistant", "searching", recipient="web.run"), node("assistant", kind="thoughts"), node("tool", "result"),
        node("assistant", "Let me look", channel="commentary"), node("assistant", "draft", channel="final", hidden=True),
        node("assistant", "A **group**\ue200cite\ue202turn0search1\ue201 of containers.", channel="final"),
        node("user", {"content_type": "image_asset_pointer"}, "And this?", kind="multimodal_text")]}
    asked = []

    def download(url, sink, limit, *a):
        asked.append(url)
        if "gone" in url:
            raise ExtractionError("The site returned HTTP 404")
        sink.write(json.dumps(chat).encode() if "broken" not in url else b"<html>")

    monkeypatch.setattr(url_handler, "download", download)
    key = "6b350178-34c8-83ec-98d1-51d12fb26ab2"
    link = f"https://chatgpt.com/share/{key}?utm=1"
    kind, [document] = url_handler.extract_url(link)
    assert kind == "url" and asked == [f"https://chatgpt.com/backend-api/share/{key}"]
    assert document.text == ("# Pods\n\n**You:**\n\nWhat is a pod?\n\n**ChatGPT:**\n\nA **group** of containers."
                             "\n\n**You:**\n\n(a picture or file)\n\nAnd this?")
    preview = service.post("/preview", json={"url": link}).json()
    assert (preview["title"], preview["description"]) == ("Pods", "ChatGPT chat with 2 questions")
    for private in ("https://chatgpt.com/c/" + key, f"https://chatgpt.com/g/g-abc/c/{key}"):
        response = service.post("/preview", json={"url": private})
        assert response.status_code == 422 and "choose Share" in response.json()["message"]
    for bad, message in (("gone" * 8, "deleted"), ("broken" * 5, "could not be read")):
        with pytest.raises(ExtractionError, match=message):
            url_handler.extract_url(f"https://chat.openai.com/share/{bad}")
    chat["linear_conversation"] = []
    with pytest.raises(ExtractionError, match="No messages"):
        url_handler.extract_url(link)
    assert url_handler.chat_id("https://chatgpt.com/") is None and url_handler.chat_id("https://a.com/share/" + key) is None


def png(size=(1000, 500), mode="RGBA"):
    from PIL import Image

    out = io.BytesIO()
    Image.new(mode, size, (255, 0, 0, 0) if mode == "RGBA" else "blue").save(out, "PNG")
    return out.getvalue()


def test_covers(service, tmp_path):
    from PIL import Image
    from pypdf import PdfWriter

    def cover(cid, extension, user="u1"):
        return service.get(f"/content/{user}/{cid}/cover", params={"extension": extension})

    pdf = PdfWriter()
    pdf.add_blank_page(300, 400)
    out = io.BytesIO()
    pdf.write(out)
    files = service.app.state.storage
    for cid, name, content in (("p1", "a.png", png()), ("d1", "a.pdf", out.getvalue()), ("b1", "b.png", b"broken")):
        (tmp_path / "f").write_bytes(content)
        files.put(str(tmp_path / "f"), "u1", cid, name)
    picture = cover("p1", "png")
    image = Image.open(io.BytesIO(picture.content))
    assert picture.headers["content-type"] == "image/webp" and image.size == (640, 320)
    assert min(image.convert("RGB").getpixel((5, 5))) > 250  # transparent becomes white, not black
    assert Image.open(io.BytesIO(cover("d1", "pdf").content)).size == (640, 854)
    assert cover("b1", "png").status_code == 404 and cover("nothing", "pdf").status_code == 404
    assert cover("p1", "png", user="u2").status_code == 404
    assert cover("p1", "../x").status_code == 422
    shutil.rmtree(files.root / "originals/u1/p1")  # kept, so not made again
    assert cover("p1", "png").content == picture.content
    service.delete("/content/u1/p1?generation=1")
    assert cover("p1", "png").status_code == 404


def test_pictures_that_would_fill_the_memory_are_skipped(monkeypatch, tmp_path):
    import covers

    (tmp_path / "f").write_bytes(png())
    monkeypatch.setattr(covers, "MAX_PIXELS", 1000)
    assert covers.make_cover(str(tmp_path / "f"), "png") is None


def test_stage_tells_what_is_happening(service, monkeypatch):
    seen = []

    def slow(path, filename, ai):
        seen.append(service.get("/content/u1/c1/stage").json()["stage"])
        return [Document("text")]

    monkeypatch.setattr(ingest, "extract_file", slow)
    upload(service)
    assert seen == ["reading"] and service.get("/content/u1/c1/stage").json() == {"stage": None}


def test_the_beginning_of_a_file_is_kept_for_its_card(service):
    text = "# Title\n\n- one   two\n- three\n" + "word " * 200
    assert upload(service, text).json()["excerpt"].startswith("# Title\n- one two\n- three\nword word")
    assert len(upload(service, text, generation=2).json()["excerpt"]) == 300
