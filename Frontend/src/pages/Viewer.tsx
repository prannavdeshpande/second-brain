import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, ExternalLink, Highlighter } from "lucide-react";
import { toast } from "sonner";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { PageState } from "@/components/common/PageState";
import { FilePreview, ItemText } from "@/components/ItemPreview";
import { Picture } from "@/components/LinkPreview";
import { Button } from "@/components/ui/button";
import { contentApi, triggerBrowserDownload } from "@/lib/api";
import { embedFor, isSharedChat } from "@/lib/embeds";
import { isAudioExtension, isImageExtension, safeHttpUrl, VIDEO_EXTS } from "@/lib/format";
import { UNSETTLED_STATUSES, type ContentItem } from "@/types/api";

const OpenedLink: React.FC<{ item: ContentItem; link: string }> = ({ item, link }) => {
  const embed = embedFor(link);
  return (
    <div className="space-y-6">
      {embed ? (
        <iframe
          src={embed.src}
          title={embed.title}
          className={`w-full rounded-lg border border-border ${embed.tall ? "h-[75vh]" : "aspect-video bg-black"}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
          // YouTube refuses to play when it can't see which site embeds the video.
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
          allowFullScreen
        />
      ) : (
        item.image && <Picture src={item.image} className="max-h-80 w-full rounded-lg object-cover" />
      )}
      {item.isPartial && (
        <p className="text-sm text-muted-foreground">
          This site shared only a title and short description. Use “Original” above to see the whole page.
        </p>
      )}
      <section aria-label="Text" className="space-y-2">
        {embed && <h2 className="text-lg font-semibold">What was read from it</h2>}
        {/* Notes on a video and shared chats are written by AI, with its formatting. */}
        <ItemText item={item} written={item.contentType === "youtube" || isSharedChat(link)} />
      </section>
    </div>
  );
};

/** Opens any saved item inside the app, so nobody is sent off to a browser. */
const Viewer: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["content", "one", id],
    queryFn: async () => (await contentApi.get(id)).data,
    refetchInterval: (q) => (q.state.data?.status && UNSETTLED_STATUSES.has(q.state.data.status) ? 3000 : false),
  });
  const item = query.data;
  const link = item && item.contentType !== "file" ? safeHttpUrl(item.source) : null;
  const ext = (item?.fileType ?? "").toLowerCase();
  const seenOrHeard = isImageExtension(ext) || isAudioExtension(ext) || VIDEO_EXTS.has(ext);

  // Opened from a message or a bookmark, there is nothing to go back to.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/library"));
  const download = async () => {
    if (!item) return;
    try {
      triggerBrowserDownload((await contentApi.download(item._id)).blob, item.source);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={back}><ArrowLeft className="h-5 w-5" /></Button>
        <div className="min-w-0 flex-1">
          <h1 dir="auto" className="truncate text-sm font-semibold">{item?.title ?? "Loading"}</h1>
          {item && (
            <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
              <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} className="h-3 w-3" />
              {link ? new URL(link).hostname : item.source}
            </p>
          )}
        </div>
        {item?.isOwner && (
          <Button variant="ghost" size="sm" asChild>
            <Link to={`/library/${id}`} aria-label="Highlight">
              <Highlighter className="h-4 w-4" /> <span className="hidden sm:inline">Highlight</span>
            </Link>
          </Button>
        )}
        {link && (
          <Button variant="ghost" size="sm" asChild>
            <a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /> Original</a>
          </Button>
        )}
        {item?.contentType === "file" && (
          <Button variant="ghost" size="icon" aria-label="Download" onClick={() => void download()}><Download className="h-4 w-4" /></Button>
        )}
      </header>
      <main className="mx-auto max-w-3xl space-y-6 p-4 pb-16">
        {query.isError ? (
          <PageState error={query.error} onRetry={() => void query.refetch()} />
        ) : !item ? (
          <PageState />
        ) : link ? (
          <OpenedLink item={item} link={link} />
        ) : (
          <>
            <FilePreview item={item} />
            {seenOrHeard && item.status === "ready" && (
              <section aria-label="Text" className="space-y-2">
                <h2 className="text-lg font-semibold">What was read from it</h2>
                <ItemText item={item} written />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default Viewer;
