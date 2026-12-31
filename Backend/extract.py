"""Turns an uploaded file into text documents."""
import email
import email.policy
import posixpath
import re
import threading
import zipfile
from contextlib import contextmanager
from dataclasses import dataclass, field
from urllib.parse import unquote

import docx2txt
import pytesseract
from bs4 import BeautifulSoup, NavigableString
from openpyxl import load_workbook
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pypdf import PdfReader

from errors import ExtractionError
from gemini import READ_DOCUMENT, READ_IMAGE, READ_MEDIA

AUDIO_VIDEO = {"mp3", "mp4", "wav", "m4a", "flac", "ogg", "aac", "mov", "webm"}
IMAGES = {"jpg", "jpeg", "png", "gif", "bmp", "tiff", "webp", "heic", "heif"}
TEXT = {"txt", "md", "csv"}
HTML = {"html", "htm"}
MAX_EXPANDED_BYTES = 300 * 1024 * 1024  # an archive, once decompressed
MAX_CHARACTERS = 5_000_000

_whisper_model = None
_whisper_lock = threading.Lock()


@dataclass
class Document:
    text: str
    metadata: dict = field(default_factory=dict)


def extract_file(path: str, filename: str, ai=None) -> list[Document]:
    """`ai` (see gemini.Gemini) reads pictures and recordings; without it, local tools do if installed."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension == "pdf":
        documents = _pdf(path)
        if ai and not _has_text(documents):  # a scan
            documents = [Document(ai.read_file(path, extension, READ_DOCUMENT))]
    elif extension == "docx":
        documents = [Document(_docx(path))]
    elif extension == "pptx":
        documents = _pptx(path)
    elif extension == "xlsx":
        documents = _xlsx(path)
    elif extension == "epub":
        documents = _epub(path)
    elif extension == "eml":
        documents = [Document(_eml(path))]
    elif extension in HTML:
        with open(path, "rb") as f:
            documents = [Document(html_text(f.read()))]
    elif extension in TEXT:
        with open(path, encoding="utf-8-sig", errors="replace") as f:
            documents = [Document(f.read())]
    elif extension in IMAGES:
        documents = [Document(ai.read_file(path, extension, READ_IMAGE) if ai else ocr_image(path))]
    elif extension in AUDIO_VIDEO:
        documents = [Document(ai.read_file(path, extension, READ_MEDIA) if ai else transcribe(path))]
    else:
        raise ExtractionError(f"Unsupported file type: .{extension}")
    if not _has_text(documents):
        raise ExtractionError("No text was found in this file")
    if sum(len(d.text) for d in documents) > MAX_CHARACTERS:
        raise ExtractionError("This file has too much text. Split it into smaller files")
    return documents


def _has_text(documents) -> bool:
    return any(d.text.strip() for d in documents)


def _pdf(path: str) -> list[Document]:
    try:
        reader = PdfReader(path)
        return [Document(page.extract_text() or "", {"page": number})
                for number, page in enumerate(reader.pages, start=1)]
    except Exception as e:  # pypdf raises many types for malformed or encrypted input
        raise ExtractionError("The PDF is damaged or password-protected") from e


def _archive(path: str, kind: str) -> zipfile.ZipFile:
    """Office files and ebooks are zip archives, and a tiny one can expand to fill memory."""
    try:
        archive = zipfile.ZipFile(path)
    except Exception as e:
        raise ExtractionError(f"The {kind} is damaged or password-protected") from e
    if sum(entry.file_size for entry in archive.infolist()) > MAX_EXPANDED_BYTES:
        archive.close()
        raise ExtractionError(f"The {kind} is too large")
    return archive


@contextmanager
def _reading(path: str, kind: str):
    with _archive(path, kind) as archive:
        try:
            yield archive
        except Exception as e:  # these libraries raise many types for malformed input
            raise ExtractionError(f"The {kind} is damaged") from e


def _docx(path: str) -> str:
    with _reading(path, "Word document"):
        return docx2txt.process(path)


def _pptx(path: str) -> list[Document]:
    def lines(shapes):
        for shape in shapes:
            if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
                yield from lines(shape.shapes)
            elif shape.has_text_frame:
                yield shape.text_frame.text
            elif getattr(shape, "has_table", False) and shape.has_table:
                yield from (" | ".join(cell.text for cell in row.cells) for row in shape.table.rows)

    with _reading(path, "presentation"):
        documents = []
        for number, slide in enumerate(Presentation(path).slides, start=1):
            parts = list(lines(slide.shapes))
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                parts.append(slide.notes_slide.notes_text_frame.text)
            documents.append(Document("\n".join(p for p in parts if p.strip()), {"page": number}))
        return documents


def _xlsx(path: str) -> list[Document]:
    # Opened here because openpyxl judges a path by its extension, and this one has none.
    with _reading(path, "spreadsheet"), open(path, "rb") as file:
        workbook = load_workbook(file, read_only=True, data_only=True)
        try:
            documents, size = [], 0
            for sheet in workbook.worksheets:
                rows = [sheet.title]
                for row in sheet.iter_rows(values_only=True):
                    # Empty cells stay, so that columns still line up.
                    line = " | ".join("" if value is None else str(value) for value in row).rstrip(" |")
                    if line:
                        rows.append(line)
                        size += len(rows[-1])
                    if size > MAX_CHARACTERS:
                        break
                if len(rows) > 1:
                    documents.append(Document("\n".join(rows)))
            return documents
        finally:
            workbook.close()


def _epub(path: str) -> list[Document]:
    with _reading(path, "ebook") as archive:
        container = BeautifulSoup(archive.read("META-INF/container.xml"), "xml")
        package = container.find("rootfile")["full-path"]
        book = BeautifulSoup(archive.read(package), "xml")
        files = {item["id"]: unquote(item["href"]) for item in book.find_all("item")}
        # The spine lists the chapters in reading order.
        chapters = [files[ref["idref"]] for ref in book.find_all("itemref") if ref["idref"] in files]
        return [Document(html_text(archive.read(posixpath.normpath(posixpath.join(posixpath.dirname(package), name)))))
                for name in chapters]


def _eml(path: str) -> str:
    try:
        with open(path, "rb") as f:
            message = email.message_from_binary_file(f, policy=email.policy.default)
        body = message.get_body(("plain", "html"))
        text = body.get_content() if body else ""
        if body and body.get_content_type() == "text/html":
            text = html_text(text)
        headers = [f"{name}: {message[name]}" for name in ("Subject", "From", "Date") if message[name]]
    except Exception as e:
        raise ExtractionError("The email is damaged") from e
    return "\n".join([*headers, "", text]) if text.strip() or message["Subject"] else ""


BLOCKS = ["address", "article", "blockquote", "dd", "div", "dt", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6",
          "hr", "li", "main", "ol", "p", "pre", "section", "table", "tr", "ul"]


def html_text(html: bytes | str) -> str:
    return soup_text(BeautifulSoup(html, "lxml"))


def soup_text(soup) -> str:
    """The text as a person sees it: blocks become paragraphs and other line breaks mean nothing."""
    for tag in soup(["script", "style", "noscript", "template"]):
        tag.decompose()
    for text in soup.find_all(string=True):
        if type(text) is not NavigableString:  # a comment, for example
            text.extract()
        elif not text.find_parent("pre"):
            text.replace_with(re.sub(r"\s+", " ", text))
    for tag in soup.find_all("br"):
        tag.replace_with("\n")
    for tag in soup.find_all(["td", "th"]):
        tag.append(" ")
    for tag in soup.find_all(BLOCKS):
        if tag.name in ("li", "tr", "dt", "dd"):
            tag.append("\n")
        else:
            tag.insert(0, "\n\n")
            tag.append("\n\n")
    text = re.sub(r"[ \t]+\n", "\n", re.sub(r"\n (?! )", "\n", soup.get_text()))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def ocr_image(source) -> str:
    """`source` is a path or binary file object."""
    try:
        with Image.open(source) as image:
            return pytesseract.image_to_string(image.convert("RGB")).strip()
    except pytesseract.TesseractNotFoundError as e:
        raise ExtractionError("Image text recognition needs Tesseract to be installed") from e
    except Exception as e:
        raise ExtractionError("The image could not be read") from e


def transcribe(path: str) -> str:
    global _whisper_model
    try:
        import whisper
    except ImportError as e:
        raise ExtractionError("Audio and video need openai-whisper to be installed") from e
    # The model is large and not thread-safe, so share one and take turns.
    with _whisper_lock:
        if _whisper_model is None:
            _whisper_model = whisper.load_model("base")
        try:
            return _whisper_model.transcribe(path)["text"].strip()
        except Exception as e:
            raise ExtractionError("The audio could not be transcribed") from e
