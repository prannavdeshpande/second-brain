import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Play } from "lucide-react";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { useLinkPreview, type useLinkAutofill } from "@/hooks/useLinkPreview";
import { detectUrlPlatform, safeHttpUrl, youtubeId } from "@/lib/format";
import type { ContentItem } from "@/types/api";

const NAMES: Record<string, string> = { youtube: "YouTube video", twitter: "X post", instagram: "Instagram post" };

export const Picture: React.FC<{ src: string; className: string }> = ({ src, className }) => {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={className} onError={() => setBroken(true)} />;
};

/** Under the address field: what was pasted, and what will be saved. */
export const PastedLink: React.FC<{ details: ReturnType<typeof useLinkAutofill> }> = ({ details }) => {
  const { link, preview, loading, failed } = details;
  if (!link) {
    return (
      <p className="text-xs text-muted-foreground">
        Paste a link from YouTube, X, Instagram or any website. The title and description are filled in for you.
      </p>
    );
  }
  const kind = detectUrlPlatform(link);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-3" aria-live="polite">
      {preview?.image && <Picture key={preview.image} src={preview.image} className="h-14 w-24 shrink-0 rounded-md object-cover" />}
      <div className="min-w-0 space-y-0.5 text-xs text-muted-foreground">
        <p className="flex items-center gap-1.5">
          <ContentTypeIcon contentType={kind} className="h-3.5 w-3.5" />
          {NAMES[kind] ?? "Web page or file"}
        </p>
        {loading && <p className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Getting the title…</p>}
        {failed && <p>The title could not be read from this site. You can type one and still save the link.</p>}
        {preview?.title && <p dir="auto" className="line-clamp-2 text-sm font-medium text-foreground">{preview.title}</p>}
      </div>
    </div>
  );
};

/** On a saved item: plays a YouTube video, or shows a card that opens the link inside the app. */
export const SavedLink: React.FC<{ item: ContentItem }> = ({ item }) => {
  const [playing, setPlaying] = useState(false);
  const link = safeHttpUrl(item.source);
  const video = link ? youtubeId(link) : null;
  const { data } = useLinkPreview(video ? null : link);
  if (!link) return null;

  if (video) {
    return (
      <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-black">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1`}
            title="YouTube video"
            className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            // YouTube refuses to play when it can't see which site embeds the video.
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className="group h-full w-full" aria-label="Play video" onClick={() => setPlaying(true)}>
            <Picture src={`https://i.ytimg.com/vi/${video}/hqdefault.jpg`} className="h-full w-full object-cover" />
            <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white transition-transform group-hover:scale-105">
              <Play className="h-6 w-6 fill-current" />
            </span>
          </button>
        )}
      </div>
    );
  }
  const image = item.image || data?.image;
  return (
    <Link to={`/view/${item._id}`} className="block overflow-hidden rounded-lg border border-border transition-colors hover:bg-muted/40">
      {image && <Picture src={image} className="max-h-48 w-full object-cover" />}
      <div className="space-y-1 p-3">
        <p dir="auto" className="line-clamp-2 text-sm font-medium">{data?.title || item.title}</p>
        {data?.description && <p dir="auto" className="line-clamp-2 text-xs text-muted-foreground">{data.description}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ContentTypeIcon contentType={item.contentType} className="h-3 w-3" /> {new URL(link).hostname}
        </p>
      </div>
    </Link>
  );
};
