import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Ban,
  Calendar,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Folder as FolderIcon,
  Highlighter,
  Globe,
  HardDrive,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SavedLink } from "@/components/LinkPreview";
import { AiSummary } from "@/components/AiSummary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { StatusBadge } from "@/components/common/StatusBadge";
import { contentApi } from "@/lib/api";
import {
  formatBytes,
  formatDate,
  getContentKindInfo,
  isAudioExtension,
  isImageExtension,
  safeHttpUrl,
} from "@/lib/format";
import type { ContentItem, Folder } from "@/types/api";
import { cn } from "@/lib/utils";

interface ContentDetailDrawerProps {
  item: ContentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder?: Folder | null;
  onEdit?: (item: ContentItem) => void;
  onShare?: (item: ContentItem) => void;
  onDelete?: (item: ContentItem) => void;
  onToggleFavorite?: (item: ContentItem) => void;
  onDownload?: (item: ContentItem) => void;
  onCancel?: (item: ContentItem) => void;
  onRetry?: (item: ContentItem) => void;
}

export const ContentDetailDrawer: React.FC<ContentDetailDrawerProps> = ({
  item,
  open,
  onOpenChange,
  folder,
  onEdit,
  onShare,
  onDelete,
  onToggleFavorite,
  onDownload,
  onCancel,
  onRetry,
}) => {
  const navigate = useNavigate();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewError(null);
    setPreviewLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?._id, open]);

  if (!item) return null;

  const kind = getContentKindInfo(item.contentType, item.fileType);
  const externalUrl = safeHttpUrl(item.source);
  const isOwner = item.isOwner;
  const canDownload = item.contentType === "file" && (!isOwner || item.status === "ready");
  const isUnsettled =
    item.status === "queued" || item.status === "processing" || item.status === "cancelling";
  const ext = (item.fileType || "").toLowerCase();
  const canInlinePreview =
    canDownload && (isImageExtension(ext) || isAudioExtension(ext) || ext === "pdf" || ext === "txt" || ext === "md");

  const handleLoadPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const { blob } = await contentApi.download(item._id);
      if (ext === "txt" || ext === "md") {
        const text = await blob.text();
        setPreviewText(text.slice(0, 20000));
      } else {
        setPreviewUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Could not load preview.");
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto border-border bg-card p-0 sm:max-w-lg">
        <div className="p-6 pb-4">
          <SheetHeader className="text-left">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
                  kind.badgeBgClass,
                )}
              >
                <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} className="h-3.5 w-3.5" />
                {kind.label}
              </span>
              {isOwner && item.status && <StatusBadge status={item.status} error={item.error} />}
              {item.isPublic && (
                <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/10 text-primary">
                  <Globe className="h-3 w-3" /> Public
                </Badge>
              )}
            </div>
            <SheetTitle className="text-xl leading-snug">{item.title}</SheetTitle>
            <SheetDescription className="break-all font-mono text-xs">
              {item.source}
            </SheetDescription>
          </SheetHeader>

          {/* Action bar */}
          <div className="mt-4 flex flex-wrap gap-2">
            {item.status === "ready" && isOwner && (
              <Button
                variant="hero"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  navigate(`/ask?q=${encodeURIComponent(`Summarize "${item.title}"`)}`);
                }}
              >
                <Sparkles className="h-3.5 w-3.5" /> Ask AI
              </Button>
            )}
            {externalUrl && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(externalUrl, "_blank", "noopener,noreferrer")}
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open link
              </Button>
            )}
            {canDownload && onDownload && (
              <Button variant="outline" size="sm" onClick={() => onDownload(item)}>
                <Download className="h-3.5 w-3.5" /> Download
              </Button>
            )}
            {isOwner && (
              <Button size="sm" onClick={() => { onOpenChange(false); navigate(`/library/${item._id}`); }}>
                <Highlighter className="h-3.5 w-3.5" /> Read and distill
              </Button>
            )}
            {isOwner && onToggleFavorite && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onToggleFavorite(item)}
                className={cn(item.isFavorite && "border-amber-500/40 text-amber-400")}
              >
                <Star className={cn("h-3.5 w-3.5", item.isFavorite && "fill-current")} />
                {item.isFavorite ? "Favorited" : "Favorite"}
              </Button>
            )}
          </div>
        </div>

        <Separator />

        <div className="flex-1 space-y-5 p-6">
          {/* Status Error */}
          {isOwner && item.status === "failed" && item.error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive/10 p-3.5 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Indexing failed</p>
                <p className="text-destructive/90">{item.error}</p>
              </div>
            </div>
          )}

          {item.contentType !== "file" && <SavedLink key={item._id} source={item.source} />}

          {isOwner && item.status === "ready" && <AiSummary key={item._id} item={item} />}

          {/* Description */}
          {item.description && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Description
              </h4>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                {item.description}
              </p>
            </div>
          )}

          {/* Inline File Preview */}
          {canInlinePreview && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Preview
                </h4>
                {!previewUrl && previewText === null && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={previewLoading}
                    onClick={handleLoadPreview}
                  >
                    {previewLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    Load preview
                  </Button>
                )}
              </div>

              {previewError && (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  {previewError}
                </p>
              )}

              {previewText !== null && (
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background/80 p-4 font-mono text-xs leading-relaxed text-foreground/90">
                  {previewText || "(Empty file)"}
                </pre>
              )}

              {previewUrl && isImageExtension(ext) && (
                <div className="overflow-hidden rounded-xl border border-border bg-background/60">
                  <img src={previewUrl} alt={item.title} className="max-h-80 w-full object-contain" />
                </div>
              )}

              {previewUrl && isAudioExtension(ext) && (
                <audio controls src={previewUrl} className="w-full" />
              )}

              {previewUrl && ext === "pdf" && (
                <iframe
                  src={previewUrl}
                  title={`Preview of ${item.title}`}
                  className="h-80 w-full rounded-xl border border-border bg-white"
                />
              )}
            </div>
          )}

          {/* Tags */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tags
            </h4>
            {item.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    #{tag}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No tags assigned.</p>
            )}
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/35 p-4 text-xs">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" /> Added
              </span>
              <p className="font-medium text-foreground">{formatDate(item.createdAt)}</p>
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" /> Updated
              </span>
              <p className="font-medium text-foreground">{formatDate(item.updatedAt)}</p>
            </div>
            {folder && (
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <FolderIcon className="h-3.5 w-3.5" /> Folder
                </span>
                <p className="font-medium text-foreground">{folder.name}</p>
              </div>
            )}
            {item.size ? (
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <HardDrive className="h-3.5 w-3.5" /> Size
                </span>
                <p className="font-medium text-foreground">{formatBytes(item.size)}</p>
              </div>
            ) : null}
            {!isOwner && item.owner?.name && (
              <div className="col-span-2 space-y-1">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> Owner
                </span>
                <p className="font-medium text-foreground">{item.owner.name}</p>
              </div>
            )}
            {isOwner && item.sharedWith && item.sharedWith.length > 0 && (
              <div className="col-span-2 space-y-1">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> Shared with
                </span>
                <p className="font-medium text-foreground">
                  {item.sharedWith.length} collaborator{item.sharedWith.length === 1 ? "" : "s"}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Owner Footer Actions */}
        {isOwner && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/80 p-4">
            <div className="flex flex-wrap gap-2">
              {onEdit && (
                <Button variant="outline" size="sm" onClick={() => onEdit(item)}>
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </Button>
              )}
              {onShare && (
                <Button variant="outline" size="sm" onClick={() => onShare(item)}>
                  <Share2 className="h-3.5 w-3.5" /> Share
                </Button>
              )}
              {isUnsettled && item.status !== "cancelling" && onCancel && (
                <Button variant="outline" size="sm" onClick={() => onCancel(item)}>
                  <Ban className="h-3.5 w-3.5" /> Cancel
                </Button>
              )}
              {item.canRetry && onRetry && (
                <Button variant="outline" size="sm" onClick={() => onRetry(item)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Retry
                </Button>
              )}
            </div>
            {onDelete && (
              <Button
                variant="outline"
                size="sm"
                className="border-destructive/30 text-destructive hover:bg-destructive/15 hover:text-destructive"
                onClick={() => onDelete(item)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};
