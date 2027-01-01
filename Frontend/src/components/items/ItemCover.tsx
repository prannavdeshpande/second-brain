import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { useObjectUrl } from "@/hooks/useObjectUrl";
import { contentApi } from "@/lib/api";
import { isImageExtension, youtubeId } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ContentItem } from "@/types/api";

type CoverItem = Pick<ContentItem, "_id" | "contentType" | "fileType"> & Partial<Pick<ContentItem, "source" | "image" | "status">>;

const hasServerCover = ({ contentType, fileType, status }: CoverItem) =>
  contentType === "file" && (!status || status === "ready") && (fileType === "pdf" || isImageExtension(fileType));

/** Whether an item can have a picture. It can still turn out that it has none. */
export const mayHavePicture = (item: CoverItem) =>
  hasServerCover(item) || Boolean(item.image) || Boolean(item.source && youtubeId(item.source));

interface ItemCoverProps {
  item: CoverItem;
  className?: string;
  /** Shown while there is no picture, or if there is none after all. */
  fallback?: React.ReactNode;
}

/** The picture of an item: a photo, the first page of a PDF, or what a website offers. */
export const ItemCover: React.FC<ItemCoverProps> = ({ item, className, fallback = null }) => {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "300px" });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const fromServer = hasServerCover(item);
  // It needs the login, so it can't simply be the address of an <img>.
  const cover = useQuery({
    queryKey: ["cover", item._id],
    queryFn: async () => (await contentApi.cover(item._id)).blob,
    enabled: fromServer && near,
    staleTime: Infinity,
    retry: false,
  });
  const own = useObjectUrl(cover.data);
  const video = item.source ? youtubeId(item.source) : null;
  const src = fromServer ? own : video ? `https://i.ytimg.com/vi/${video}/hqdefault.jpg` : item.image;

  if (broken || cover.isError) return <>{fallback}</>;
  return (
    <div ref={box} className={cn("relative overflow-hidden bg-hover", className)}>
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className={cn("h-full w-full object-cover", item.fileType === "pdf" ? "object-top" : "object-[50%_15%]")}
        />
      )}
      {video && (
        <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded bg-black/75 text-white">
          <Play className="h-3.5 w-3.5 fill-current" />
        </span>
      )}
    </div>
  );
};

const TONES = ["bg-[#3B4A3F]", "bg-[#28434A]", "bg-[#3A3D52]"];

/** A cover made of the title, for items with nothing better. Always the same colour for the same item. */
export const TitleCover: React.FC<{ id: string; title: React.ReactNode; className?: string }> = ({ id, title, className }) => (
  <div className={cn("flex items-end p-4 text-[#EEF1EE]", TONES[parseInt(id.slice(-4), 16) % TONES.length], className)}>
    <div dir="auto" className="line-clamp-3 break-words font-headline text-2xl font-semibold">{title}</div>
  </div>
);

/** A small square for rows. */
export const ItemThumb: React.FC<{ item: CoverItem; className?: string }> = ({ item, className }) => {
  const icon = (
    <div className={cn("flex shrink-0 items-center justify-center rounded bg-hover", className)}>
      <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} />
    </div>
  );
  return mayHavePicture(item) ? <ItemCover item={item} className={cn("shrink-0 rounded", className)} fallback={icon} /> : icon;
};
