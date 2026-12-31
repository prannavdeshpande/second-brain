"""Turns a URL into text documents."""
import json
import logging
import os
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from urllib.parse import parse_qs, quote, unquote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

from errors import ExtractionError, TemporaryError
from extract import Document, extract_file, ocr_image, soup_text, transcribe
from gemini import READ_IMAGE, READ_MEDIA
from safe_http import download

log = logging.getLogger(__name__)

MAX_PREVIEW_BYTES = 2 * 1024 * 1024
MAX_PAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_VIDEO_BYTES = 200 * 1024 * 1024
MAX_CHAT_BYTES = 30 * 1024 * 1024
MAX_PAGE_IMAGES = 5
MAX_FILE_BYTES = 50 * 1024 * 1024
SHORT_PAGE = 300  # characters

# Links straight to a file, by the type the site reports.
FILES = {
    "application/pdf": "pdf", "application/epub+zip": "epub", "message/rfc822": "eml", "text/csv": "csv",
    "text/markdown": "md",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic",
    "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav",
    "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/flac": "flac", "audio/aac": "aac",
    "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
}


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


def extract_url(url: str, ai=None) -> tuple[str, list[Document]]:
    """Return (content type, documents). Raises rather than returning error text."""
    if urlparse(url).scheme not in ("http", "https"):
        raise ExtractionError("Only http and https URLs are supported")
    platform = platform_of(url)
    documents = {
        "youtube": _youtube,
        "twitter": _twitter,
        "instagram": _instagram,
        "url": _web_page,
    }[platform](url, ai)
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


def _image_text(url: str, ai=None) -> str | None:
    """Read an image that only supplements the main text; failures are not fatal."""
    try:
        if ai:
            with tempfile.NamedTemporaryFile() as tmp:
                kind = _mime(download(url, tmp, MAX_IMAGE_BYTES))
                tmp.flush()
                return ai.read_file(tmp.name, FILES.get(kind, "jpg"), READ_IMAGE)
        buffer = BytesIO()
        download(url, buffer, MAX_IMAGE_BYTES)
        buffer.seek(0)
        return ocr_image(buffer)
    except (ExtractionError, TemporaryError) as e:
        log.info("Skipping image: %s", e)
        return None


def _video_text(url: str, ai=None) -> str | None:
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4") as tmp:
            download(url, tmp, MAX_VIDEO_BYTES, timeout=60)
            tmp.flush()
            return ai.read_file(tmp.name, "mp4", READ_MEDIA) if ai else transcribe(tmp.name)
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


def _youtube(url: str, ai=None) -> list[Document]:
    video_id = youtube_id(url)
    if not video_id:
        raise ExtractionError("This is not a link to a YouTube video")
    if os.getenv("RAPIDAPI_KEY") or not ai:
        try:
            return [Document(_transcript(video_id))]
        except (ExtractionError, TemporaryError) as e:
            if not ai:
                raise
            log.info("Reading the video with AI instead: %s", e)
    # A clean link, so that a playlist or start time can't change what is read.
    return [Document(ai.read_youtube(f"https://www.youtube.com/watch?v={video_id}"))]


def _transcript(video_id: str) -> str:
    data = _rapidapi("youtube-transcript3.p.rapidapi.com", "/api/transcript", {"videoId": video_id})
    items = data.get("transcript")
    text = " ".join(i["text"] for i in items if isinstance(i, dict) and i.get("text")) if isinstance(items, list) else ""
    if not text.strip():
        raise ExtractionError("No transcript is available for this video")
    return text


def _twitter(url: str, ai=None) -> list[Document]:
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
                    if ocr := _image_text(media["media_url_https"], ai):
                        documents.append(Document(f"Image in post by {author}:\n{ocr}"))
    return documents


def _instagram(url: str, ai=None) -> list[Document]:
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
            text = _video_text(node["video_url"], ai)
        elif node.get("display_url"):
            text = _image_text(node["display_url"], ai)
        else:
            text = None
        if text:
            parts.append(text)
    if not parts:
        raise ExtractionError("No text was found in this post")
    author = (data.get("owner") or {}).get("username", "unknown")
    return [Document(f"Author: @{author}\n\n" + "\n\n".join(parts))]


def _mime(response) -> str:
    return response.headers.get("Content-Type", "text/html").split(";")[0].strip().lower()


def chat_id(url: str) -> str | None:
    """The id in a link to a shared ChatGPT chat. Raises for a link that only its owner can open."""
    parts = urlparse(url)
    if (parts.hostname or "").lower().removeprefix("www.") not in ("chatgpt.com", "chat.openai.com"):
        return None
    path = [p for p in parts.path.split("/") if p]
    if "c" in path[:-1]:
        raise ExtractionError("This is the private address of a ChatGPT chat, which only you can open. "
                              "In ChatGPT choose Share, copy that link and save it instead")
    return path[-1] if len(path) > 1 and path[0] == "share" and re.fullmatch(r"[\w-]{20,64}", path[-1]) else None


def _shared_chat(shared: str, timeout: int = 15) -> tuple[str, list[tuple[str, str]]]:
    """Title and messages of a shared ChatGPT chat.

    The page itself is empty until a browser runs its scripts, so this reads the public
    data they load. That is not a documented API and may change.
    """
    body = BytesIO()
    try:
        download(f"https://chatgpt.com/backend-api/share/{shared}", body, MAX_CHAT_BYTES, timeout)
    except ExtractionError as e:
        raise ExtractionError("This shared chat can't be opened. The link may have been deleted") from e
    try:
        data = json.loads(body.getvalue())
        messages = []
        for node in data["linear_conversation"]:
            message = node.get("message") or {}
            role, content = (message.get("author") or {}).get("role"), message.get("content") or {}
            if (role not in ("user", "assistant") or message.get("recipient") != "all"
                    or content.get("content_type") not in ("text", "multimodal_text")
                    or (message.get("metadata") or {}).get("is_visually_hidden_from_conversation")
                    or message.get("channel") not in (None, "final")):
                continue  # system messages, searches, thinking and other steps that a reader doesn't see
            text = "\n\n".join(p if isinstance(p, str) else "(a picture or file)" for p in content.get("parts") or [])
            text = re.sub("\ue200.*?\ue201", "", text, flags=re.S).strip()  # marks for buttons and sources
            if text:
                messages.append((role, text))
        return str(data.get("title") or "ChatGPT chat"), messages
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise ExtractionError("This shared chat could not be read") from e


def _web_page(url: str, ai=None) -> list[Document]:
    if shared := chat_id(url):
        title, messages = _shared_chat(shared)
        if not messages:
            raise ExtractionError("No messages were found in this shared chat")
        names = {"user": "You", "assistant": "ChatGPT"}
        return [Document("\n\n".join([f"# {title}", *(f"**{names[role]}:**\n\n{text}" for role, text in messages)]))]
    with tempfile.NamedTemporaryFile() as tmp:
        resp = download(url, tmp, MAX_FILE_BYTES)
        tmp.flush()
        mime = _mime(resp)
        extension = FILES.get(mime)
        if mime == "application/octet-stream":  # the site doesn't know, but the address may say
            extension = os.path.splitext(urlparse(resp.url).path)[1].lstrip(".").lower() or None
        if extension:
            return extract_file(tmp.name, f"link.{extension}", ai)
        if os.path.getsize(tmp.name) > MAX_PAGE_BYTES:
            raise ExtractionError("The page or file is too large")
        with open(tmp.name, "rb") as f:
            body = f.read()
    if mime == "text/plain":
        return [Document(body.decode(resp.encoding or "utf-8", "replace"))]
    if mime not in ("text/html", "application/xhtml+xml"):
        raise ExtractionError(f"Links to {mime} files are not supported; upload the file instead")

    soup = BeautifulSoup(body, "lxml")
    title, description, picture = _details(soup)
    about = "\n".join(part for part in (title, description) if part)
    images = [urljoin(resp.url, img["src"]) for img in soup.find_all("img", src=True)
              if not _is_small(img)]
    for tag in soup(["title", "header", "footer", "nav", "aside"]):
        tag.decompose()
    articles = soup.find_all("article")
    main = soup.find("main") or (articles[0] if len(articles) == 1 else None)
    text = soup_text(main) if main else ""
    if len(text) < SHORT_PAGE:  # not where this page keeps its text
        text = soup_text(soup)
    # Pages that load their text with scripts, and most video sites, give little more than this.
    metadata = {"partial": True} if len(text) < SHORT_PAGE and len(text) < len(about) else {}
    picture = urljoin(resp.url, picture) if picture else ""
    if picture.startswith("https://"):
        metadata["image"] = picture[:2048]
    documents = [Document("\n\n".join(part for part in (about, text) if part), metadata)]
    for image in [i for i in images if i.startswith("http")][:MAX_PAGE_IMAGES]:
        if found := _image_text(image):
            documents.append(Document(found))
    return documents


def _details(soup) -> tuple[str, str, str]:
    def meta(*names):
        for name in names:
            tag = soup.find("meta", attrs={"property": name}) or soup.find("meta", attrs={"name": name})
            if tag and (tag.get("content") or "").strip():
                return tag["content"].strip()
        return ""

    title = meta("og:title") or (soup.title.get_text(strip=True) if soup.title else "")
    return title, meta("og:description", "description"), meta("og:image", "twitter:image")


def preview_url(url: str) -> dict:
    """What to show for a link before it is saved. Quick, and without AI."""
    platform = platform_of(url)
    result = {"type": platform, "title": "", "description": "", "image": ""}
    parts = [p for p in urlparse(url).path.split("/") if p]
    if platform == "youtube":
        video_id = youtube_id(url)
        if not video_id:
            raise ExtractionError("This is not a link to a YouTube video")
        clean = f"https://www.youtube.com/watch?v={video_id}"
        result["image"] = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
        with ThreadPoolExecutor(2) as pool:
            page = pool.submit(_page_details, clean)
            body = BytesIO()
            download(f"https://www.youtube.com/oembed?format=json&url={quote(clean, safe='')}", body, MAX_PREVIEW_BYTES, 8)
            try:
                info = json.loads(body.getvalue())
                result["title"] = str(info.get("title") or "")
                if info.get("author_name"):
                    result["description"] = f"YouTube video by {info['author_name']}"
            except (ValueError, AttributeError) as e:
                raise TemporaryError("YouTube returned an unexpected response") from e
            try:
                # Without the real page, YouTube describes itself instead of the video.
                title, description, _ = page.result()
                if description and title == result["title"]:
                    result["description"] = description
            except (ExtractionError, TemporaryError) as e:
                log.info("No description for a video: %s", e)
    elif platform == "twitter":  # these two show visitors nothing without signing in
        result["title"] = f"X post by @{parts[0]}" if len(parts) > 2 and parts[1] == "status" else "X post"
    elif platform == "instagram":
        result["title"] = "Instagram post"
    elif shared := chat_id(url):
        result["title"], messages = _shared_chat(shared, 8)
        questions = sum(role == "user" for role, _ in messages)
        result["description"] = f"ChatGPT chat with {questions} question{'' if questions == 1 else 's'}"
    else:
        result["title"], result["description"], image = _page_details(url)
        result["image"] = urljoin(url, image) if image else ""
        result["title"] = result["title"] or unquote(parts[-1] if parts else urlparse(url).hostname or "")
    if not result["image"].startswith("https://"):
        result["image"] = ""
    return result


def _page_details(url: str) -> tuple[str, str, str]:
    body = BytesIO()
    try:
        download(url, body, MAX_PREVIEW_BYTES, 8)
    except ExtractionError:
        if body.tell() < MAX_PREVIEW_BYTES // 2:
            raise  # not just too long: the start of a page is enough here
    start = body.getvalue()
    if b"<html" not in start[:5000].lower() and b"<head" not in start[:5000].lower():
        return "", "", ""  # a file
    return _details(BeautifulSoup(start, "lxml"))


def _is_small(img) -> bool:
    return any(str(img.get(a, "")).isdigit() and int(img[a]) < 100 for a in ("width", "height"))
