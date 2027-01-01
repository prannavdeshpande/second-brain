import type { ContentType } from "@/types/api";

// Must stay in sync with Backend/middleware/uploadMiddleware.js and Backend/extract.py
export const ALLOWED_EXTENSIONS = [
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "epub",
  "eml",
  "html",
  "htm",
  "csv",
  "txt",
  "md",
  "jpg",
  "jpeg",
  "png",
  "gif",
  "bmp",
  "tiff",
  "webp",
  "heic",
  "heif",
  "mp3",
  "mp4",
  "wav",
  "m4a",
  "flac",
  "ogg",
  "aac",
  "mov",
  "webm",
] as const;

export const DOCUMENT_EXTS = new Set(["txt", "docx", "pptx", "xlsx", "epub", "eml", "html", "htm", "csv"]);
export const VIDEO_EXTS = new Set(["mp4", "mov", "webm"]);

export const ALLOWED_EXTENSIONS_SET = new Set<string>(ALLOWED_EXTENSIONS);

export const ACCEPT_ATTRIBUTE = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export function getFileExtension(filename: string): string {
  const parts = filename.split(".");
  if (parts.length < 2) return "";
  return parts[parts.length - 1].toLowerCase();
}

export function validateUploadFile(file: File): string | null {
  const ext = getFileExtension(file.name);
  if (!ext || !ALLOWED_EXTENSIONS_SET.has(ext)) {
    return `Unsupported file type ".${ext || "unknown"}". Supported: ${ALLOWED_EXTENSIONS.join(", ")}`;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds the ${formatBytes(MAX_FILE_SIZE_BYTES)} limit (${formatBytes(file.size)}).`;
  }
  if (file.size === 0) {
    return "File is empty.";
  }
  return null;
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, index);
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "narrow" });
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 604800) return rtf.format(Math.round(diffSec / 86400), "day");
  if (abs < 2592000) return rtf.format(Math.round(diffSec / 604800), "week");
  return formatDate(iso);
}

export function safeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "bmp", "tiff", "webp", "heic", "heif"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "m4a", "flac", "ogg", "aac"]);

const KINDS: Record<string, string> = {
  pdf: "PDF", docx: "Word", pptx: "Slides", xlsx: "Spreadsheet", csv: "Spreadsheet", epub: "Ebook", eml: "Email",
  html: "Web page", htm: "Web page", md: "Note", txt: "Note",
};

/** What an item is, in one word people use. */
export function kindLabel({ contentType, fileType, source }: { contentType: ContentType; fileType?: string; source?: string }): string {
  if (contentType === "youtube") return "YouTube";
  if (contentType === "twitter") return "X post";
  if (contentType === "instagram") return "Instagram";
  if (contentType === "file") {
    const ext = (fileType ?? "").toLowerCase();
    return KINDS[ext] ?? (IMAGE_EXTS.has(ext) ? "Photo" : AUDIO_EXTS.has(ext) ? "Audio" : VIDEO_EXTS.has(ext) ? "Video" : "File");
  }
  const link = safeHttpUrl(source);
  return link ? new URL(link).hostname.replace(/^www\./, "") : "Link";
}

/** Text without the marks of Markdown, for a few lines on a card. */
export const plainText = (text: string) =>
  text.replace(/```|\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#{1,6}|[-*>]|\d+\.)\s+/gm, "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

/** The most useful words about an item: the person's own, then a summary, then how it begins. */
export const itemLines = (item: { description?: string; aiSummary?: string; excerpt?: string }) =>
  plainText(item.description || item.aiSummary || item.excerpt || "");

export function suggestTitleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, "");
  return withoutExt.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

export function isImageExtension(ext?: string): boolean {
  return Boolean(ext && IMAGE_EXTS.has(ext.toLowerCase()));
}

export function isAudioExtension(ext?: string): boolean {
  return Boolean(ext && AUDIO_EXTS.has(ext.toLowerCase()));
}

export function detectUrlPlatform(raw: string): "youtube" | "twitter" | "instagram" | "url" {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.includes("youtube.com") || host === "youtu.be") return "youtube";
    if (host.includes("twitter.com") || host === "x.com" || host.endsWith(".x.com")) return "twitter";
    if (host.includes("instagram.com")) return "instagram";
    return "url";
  } catch {
    return "url";
  }
}

export function youtubeId(raw: string): string | null {
  if (detectUrlPlatform(raw) !== "youtube") return null;
  const { hostname, pathname, searchParams } = new URL(raw);
  const [first, second] = pathname.split("/").filter(Boolean);
  const id = hostname === "youtu.be" ? first : searchParams.get("v") ?? (["shorts", "embed", "live", "v"].includes(first) ? second : null);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function parseTagList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 20),
    ),
  );
}
