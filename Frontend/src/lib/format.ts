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

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (abs < 60) return rtf.format(diffSec, "second");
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

export interface ContentKindInfo {
  label: string;
  colorClass: string;
  badgeBgClass: string;
  dotColor: string;
}

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "bmp", "tiff", "webp", "heic", "heif"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "m4a", "flac", "ogg", "aac"]);

export function getContentKindInfo(contentType?: ContentType, fileType?: string): ContentKindInfo {
  const ext = (fileType || "").toLowerCase();

  if (contentType === "youtube") {
    return {
      label: "YouTube",
      colorClass: "text-rose-400",
      badgeBgClass: "bg-rose-500/10 border-rose-500/25 text-rose-300",
      dotColor: "#fb7185",
    };
  }
  if (contentType === "twitter") {
    return {
      label: "X / Twitter",
      colorClass: "text-sky-400",
      badgeBgClass: "bg-sky-500/10 border-sky-500/25 text-sky-300",
      dotColor: "#38bdf8",
    };
  }
  if (contentType === "instagram") {
    return {
      label: "Instagram",
      colorClass: "text-pink-400",
      badgeBgClass: "bg-pink-500/10 border-pink-500/25 text-pink-300",
      dotColor: "#f472b6",
    };
  }
  if (ext === "pdf") {
    return {
      label: "PDF",
      colorClass: "text-red-400",
      badgeBgClass: "bg-red-500/10 border-red-500/25 text-red-300",
      dotColor: "#f87171",
    };
  }
  if (ext === "md") {
    return {
      label: "Markdown",
      colorClass: "text-tertiary",
      badgeBgClass: "bg-surface-high border-border text-tertiary",
      dotColor: "#FFB3B1",
    };
  }
  if (DOCUMENT_EXTS.has(ext)) {
    return {
      label: ext.toUpperCase(),
      colorClass: "text-primary",
      badgeBgClass: "bg-surface-high border-border text-primary",
      dotColor: "#1A73E8",
    };
  }
  if (IMAGE_EXTS.has(ext)) {
    return {
      label: ext.toUpperCase(),
      colorClass: "text-emerald-400",
      badgeBgClass: "bg-emerald-500/10 border-emerald-500/25 text-emerald-300",
      dotColor: "#34d399",
    };
  }
  if (AUDIO_EXTS.has(ext)) {
    return {
      label: ext.toUpperCase(),
      colorClass: "text-amber-400",
      badgeBgClass: "bg-amber-500/10 border-amber-500/25 text-amber-300",
      dotColor: "#fbbf24",
    };
  }
  if (VIDEO_EXTS.has(ext)) {
    return {
      label: "Video",
      colorClass: "text-fuchsia-400",
      badgeBgClass: "bg-fuchsia-500/10 border-fuchsia-500/25 text-fuchsia-300",
      dotColor: "#e879f9",
    };
  }
  if (contentType === "url") {
    return {
      label: "Web Link",
      colorClass: "text-cyan-400",
      badgeBgClass: "bg-cyan-500/10 border-cyan-500/25 text-cyan-300",
      dotColor: "#22d3ee",
    };
  }
  if (contentType === "file") {
    return {
      label: ext ? ext.toUpperCase() : "File",
      colorClass: "text-primary",
      badgeBgClass: "bg-surface-high border-border text-primary",
      dotColor: "#1A73E8",
    };
  }
  return {
    label: "Item",
    colorClass: "text-muted-foreground",
    badgeBgClass: "bg-secondary border-border text-muted-foreground",
    dotColor: "#94a3b8",
  };
}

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
