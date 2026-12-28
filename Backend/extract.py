"""Turns an uploaded file into text documents."""
import threading
import zipfile
from dataclasses import dataclass, field

import docx2txt
import pytesseract
from PIL import Image
from pypdf import PdfReader

from errors import ExtractionError

AUDIO_VIDEO = {"mp3", "mp4", "wav", "m4a", "flac", "ogg"}
IMAGES = {"jpg", "jpeg", "png", "gif", "bmp", "tiff", "webp"}
TEXT = {"txt", "md"}
MAX_DOCX_BYTES = 100 * 1024 * 1024  # once decompressed

_whisper_model = None
_whisper_lock = threading.Lock()


@dataclass
class Document:
    text: str
    metadata: dict = field(default_factory=dict)


def extract_file(path: str, filename: str) -> list[Document]:
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension == "pdf":
        documents = _pdf(path)
    elif extension == "docx":
        documents = [Document(_docx(path))]
    elif extension in TEXT:
        with open(path, encoding="utf-8-sig", errors="replace") as f:
            documents = [Document(f.read())]
    elif extension in IMAGES:
        documents = [Document(ocr_image(path))]
    elif extension in AUDIO_VIDEO:
        documents = [Document(transcribe(path))]
    else:
        raise ExtractionError(f"Unsupported file type: .{extension}")
    if not any(d.text.strip() for d in documents):
        raise ExtractionError("No text was found in this file")
    return documents


def _pdf(path: str) -> list[Document]:
    try:
        reader = PdfReader(path)
        return [Document(page.extract_text() or "", {"page": number})
                for number, page in enumerate(reader.pages, start=1)]
    except Exception as e:  # pypdf raises many types for malformed or encrypted input
        raise ExtractionError("The PDF is damaged or password-protected") from e


def _docx(path: str) -> str:
    try:
        # A tiny file can expand to fill memory.
        with zipfile.ZipFile(path) as archive:
            expanded = sum(entry.file_size for entry in archive.infolist())
    except Exception as e:
        raise ExtractionError("The Word document is damaged") from e
    if expanded > MAX_DOCX_BYTES:
        raise ExtractionError("The Word document is too large")
    try:
        return docx2txt.process(path)
    except Exception as e:
        raise ExtractionError("The Word document is damaged") from e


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
