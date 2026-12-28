"""Turns a URL into text documents."""
import logging
import os
import re
import tempfile
from io import BytesIO
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

from errors import ExtractionError, TemporaryError
from extract import Document, ocr_image, transcribe
from safe_http import download

log = logging.getLogger(__name__)

MAX_PAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_VIDEO_BYTES = 200 * 1024 * 1024
MAX_PAGE_IMAGES = 5


def platform_of(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()

    def on(*domains):
        return any(host == d or host.endswith("." + d) for d in domains)

    if on("youtube.com", "youtu.be"):
        return "youtube"
    if on("twitter.com", "x.com"):
        return "twitter"
    if on("instagram.com"):
        return "instagram"
    return "url"


def extract_url(url: str) -> tuple[str, list[Document]]:
    """Return (content type, documents). Raises rather than returning error text."""
    if urlparse(url).scheme not in ("http", "https"):
        raise ExtractionError("Only http and https URLs are supported")
    platform = platform_of(url)
    documents = {
        "youtube": _youtube,
        "twitter": _twitter,
        "instagram": _instagram,
        "url": _web_page,
    }[platform](url)
    if not any(d.text.strip() for d in documents):
        raise ExtractionError("No text could be extracted from this URL")
    return platform, documents


def _rapidapi(host: str, path: str, params: dict) -> dict:
    key = os.getenv("RAPIDAPI_KEY")
    if not key:
        raise ExtractionError("Importing from this platform needs RAPIDAPI_KEY to be configured")
    try:
        resp = requests.get(
            f"https://{host}{path}",
            headers={"x-rapidapi-key": key, "x-rapidapi-host": host},
            params=params,
            timeout=30,
        )
    except requests.RequestException as e:
        raise TemporaryError("The import provider could not be reached") from e
    if resp.status_code == 429 or resp.status_code >= 500:
        raise TemporaryError(f"The import provider returned HTTP {resp.status_code}")
    if not resp.ok:
        raise ExtractionError(f"The import provider returned HTTP {resp.status_code}")
    try:
        data = resp.json()
    except ValueError as e:
        raise TemporaryError("The import provider returned an invalid response") from e
    if not isinstance(data, dict):
        raise ExtractionError("The import provider returned an unexpected response")
    return data


def _image_text(url: str) -> str | None:
    """OCR an image that only supplements the main text; failures are not fatal."""
    try:
        buffer = BytesIO()
        download(url, buffer, MAX_IMAGE_BYTES)
        buffer.seek(0)
        return ocr_image(buffer)
    except (ExtractionError, TemporaryError) as e:
        log.info("Skipping image: %s", e)
        return None


def _video_text(url: str) -> str | None:
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4") as tmp:
            download(url, tmp, MAX_VIDEO_BYTES, timeout=60)
            tmp.flush()
            return transcribe(tmp.name)
    except (ExtractionError, TemporaryError) as e:
        log.info("Skipping video: %s", e)
        return None


def youtube_id(url: str) -> str | None:
    parsed = urlparse(url)
    parts = [p for p in parsed.path.split("/") if p]
    if (parsed.hostname or "").lower().endswith("youtu.be"):
        candidate = parts[0] if parts else ""
    elif len(parts) >= 2 and parts[0] in ("embed", "shorts", "live"):
        candidate = parts[1]
    else:
        candidate = parse_qs(parsed.query).get("v", [""])[0]
    return candidate if re.fullmatch(r"[A-Za-z0-9_-]{11}", candidate) else None


def _youtube(url: str) -> list[Document]:
    video_id = youtube_id(url)
    if not video_id:
        raise ExtractionError("This is not a link to a YouTube video")
    data = _rapidapi("youtube-transcript3.p.rapidapi.com", "/api/transcript", {"videoId": video_id})
    items = data.get("transcript")
    if not isinstance(items, list):
        raise ExtractionError("No transcript is available for this video")
    return [Document(" ".join(i["text"] for i in items if isinstance(i, dict) and i.get("text")))]


def _twitter(url: str) -> list[Document]:
    match = re.search(r"/status/(\d+)", urlparse(url).path)
    if not match:
        raise ExtractionError("This is not a link to a post")
    data = _rapidapi("twitter241.p.rapidapi.com", "/tweet", {"pid": match.group(1)})
    thread = (data.get("data") or {}).get("threaded_conversation_with_injections_v2") or {}
    documents = []
    for instruction in thread.get("instructions") or []:
        if instruction.get("type") != "TimelineAddEntries":
            continue
        for entry in instruction.get("entries") or []:
            item = (entry.get("content") or {}).get("itemContent") or {}
            tweet = (item.get("tweet_results") or {}).get("result") or {}
            legacy = tweet.get("legacy") or {}
            text = (legacy.get("full_text") or "").strip()
            if tweet.get("__typename") != "Tweet" or not text:
                continue
            user = ((tweet.get("core") or {}).get("user_results") or {}).get("result") or {}
            profile = user.get("legacy") or {}
            author = f"{profile.get('name', 'Unknown')} (@{profile.get('screen_name', 'unknown')})"
            documents.append(Document(f"Author: {author}\n\nPost: {text}"))
            for media in (legacy.get("extended_entities") or {}).get("media") or []:
                if media.get("type") == "photo" and media.get("media_url_https"):
                    if ocr := _image_text(media["media_url_https"]):
                        documents.append(Document(f"Image in post by {author}:\n{ocr}"))
    return documents


def _instagram(url: str) -> list[Document]:
    match = re.search(r"/(?:p|reel|tv)/([^/]+)", urlparse(url).path)
    if not match:
        raise ExtractionError("This is not a link to an Instagram post")
    data = _rapidapi(
        "instagram-scraper-stable-api.p.rapidapi.com",
        "/get_media_data_v2.php",
        {"media_code": match.group(1)},
    )
    edges = (data.get("edge_media_to_caption") or {}).get("edges") or []
    caption = ((edges[0].get("node") or {}).get("text") or "") if edges else ""
    children = (data.get("edge_sidecar_to_children") or {}).get("edges") or []
    nodes = [edge.get("node") or {} for edge in children] or [data]

    parts = [caption] if caption.strip() else []
    for node in nodes:
        if node.get("is_video") and node.get("video_url"):
            text = _video_text(node["video_url"])
        elif node.get("display_url"):
            text = _image_text(node["display_url"])
        else:
            text = None
        if text:
            parts.append(text)
    if not parts:
        raise ExtractionError("No text was found in this post")
    author = (data.get("owner") or {}).get("username", "unknown")
    return [Document(f"Author: @{author}\n\n" + "\n\n".join(parts))]


def _web_page(url: str) -> list[Document]:
    buffer = BytesIO()
    resp = download(url, buffer, MAX_PAGE_BYTES)
    mime = resp.headers.get("Content-Type", "text/html").split(";")[0].strip().lower()
    if mime == "text/plain":
        return [Document(buffer.getvalue().decode(resp.encoding or "utf-8", "replace"))]
    if mime not in ("text/html", "application/xhtml+xml"):
        raise ExtractionError(f"Links to {mime} files are not supported; upload the file instead")

    soup = BeautifulSoup(buffer.getvalue(), "html.parser")
    images = [urljoin(resp.url, img["src"]) for img in soup.find_all("img", src=True)
              if not _is_small(img)]
    for tag in soup(["script", "style", "noscript", "header", "footer", "nav", "aside"]):
        tag.decompose()
    documents = [Document(" ".join(soup.stripped_strings))]
    for image in [i for i in images if i.startswith("http")][:MAX_PAGE_IMAGES]:
        if text := _image_text(image):
            documents.append(Document(text))
    return documents


def _is_small(img) -> bool:
    return any(str(img.get(a, "")).isdigit() and int(img[a]) < 100 for a in ("width", "height"))
