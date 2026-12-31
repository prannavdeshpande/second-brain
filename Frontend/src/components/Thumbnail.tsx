import React, { useEffect, useRef, useState } from "react";
import { Picture } from "@/components/LinkPreview";
import { useOriginal } from "@/hooks/useOriginal";
import { isImageExtension, youtubeId } from "@/lib/format";
import type { ContentItem } from "@/types/api";

const MAX_BYTES = 4 * 1024 * 1024;
const LOOK = "h-36 w-full object-cover";

/** An uploaded photo. There is no small version of it, so it is fetched only when it comes into view. */
const Photo: React.FC<{ item: ContentItem }> = ({ item }) => {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: "200px" });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  const { url, isError } = useOriginal(item, seen);
  if (isError) return null;
  return <div ref={box} className="h-36 w-full bg-muted/40">{url && <Picture key={url} src={url} className={LOOK} />}</div>;
};

/** The picture on a library card, for items that have one. */
export const Thumbnail: React.FC<{ item: ContentItem }> = ({ item }) => {
  if (item.contentType === "file") {
    const small = isImageExtension(item.fileType) && (item.size ?? 0) <= MAX_BYTES && (!item.status || item.status === "ready");
    return small ? <Photo item={item} /> : null;
  }
  const video = youtubeId(item.source);
  const src = video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : item.image;
  return src ? <Picture src={src} className={LOOK} /> : null;
};
