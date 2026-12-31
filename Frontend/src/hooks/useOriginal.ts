import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { contentApi } from "@/lib/api";
import type { ContentItem } from "@/types/api";

// Safari plays nothing without the type. HTML and SVG are left out on purpose: opened as a page, they could run code here.
const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
  tiff: "image/tiff", heic: "image/heic", heif: "image/heif", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4",
  flac: "audio/flac", ogg: "audio/ogg", aac: "audio/aac", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  pdf: "application/pdf",
};

/** The uploaded file, with an address that a picture or player can use. */
export function useOriginal(item: ContentItem, enabled: boolean) {
  const query = useQuery({
    queryKey: ["original", item._id, item.size],
    queryFn: async () => {
      const { blob } = await contentApi.download(item._id);
      return new Blob([blob], { type: TYPES[(item.fileType ?? "").toLowerCase()] ?? "application/octet-stream" });
    },
    enabled,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!query.data) return setUrl(null);
    const address = URL.createObjectURL(query.data);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [query.data]);
  return { ...query, url };
}
