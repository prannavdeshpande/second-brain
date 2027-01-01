"""Small pictures of uploaded files, for the cards in the library."""
import io
import logging
import threading

import pypdfium2
from PIL import Image, ImageOps

log = logging.getLogger(__name__)

WIDTH = 640  # sharp on a phone, about 30 KB
MAX_PIXELS = 100_000_000  # a small file can hold a picture that fills the memory
PICTURES = {"jpg", "jpeg", "png", "gif", "bmp", "tiff", "webp"}
pdfium = threading.Lock()  # the library is not safe to use from several threads


def make_cover(path: str, extension: str) -> bytes | None:
    """A WebP picture, or None if this file can't have one."""
    try:
        if extension == "pdf":
            picture = _first_page(path)
        elif extension in PICTURES:
            picture = Image.open(path)
            if picture.width * picture.height > MAX_PIXELS:
                return None
            picture.draft("RGB", (WIDTH * 2, WIDTH * 2))  # JPEGs are then read at a smaller size
            picture = ImageOps.exif_transpose(picture)
        else:
            return None
        if picture.mode in ("RGBA", "LA", "P"):
            picture = picture.convert("RGBA")
            picture = Image.alpha_composite(Image.new("RGBA", picture.size, "white"), picture)
        picture = picture.convert("RGB")
        picture.thumbnail((WIDTH, WIDTH * 2), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        picture.save(out, "WEBP", quality=78)
        return out.getvalue()
    except Exception as e:  # damaged or protected: the card does without a picture
        log.info("No cover for a .%s file: %r", extension, e)
        return None


def _first_page(path: str) -> Image.Image:
    with pdfium:
        document = pypdfium2.PdfDocument(path)
        try:
            page = document[0]
            width, height = page.get_size()
            scale = min(WIDTH / width, WIDTH * 2 / height)
            return page.render(scale=scale).to_pil().copy()
        finally:
            document.close()
