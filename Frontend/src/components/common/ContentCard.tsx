import React from "react";
import { motion } from "framer-motion";
import {
  Ban,
  Download,
  Edit3,
  ExternalLink,
  Folder as FolderIcon,
  Globe,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Share2,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { StatusBadge } from "@/components/common/StatusBadge";
import type { ContentItem, Folder } from "@/types/api";
import {
  formatBytes,
  formatRelativeTime,
  getContentKindInfo,
  safeHttpUrl,
} from "@/lib/format";
import { cn } from "@/lib/utils";

interface ContentCardProps {
  item: ContentItem;
  viewMode: "grid" | "list";
  folder?: Folder | null;
  index?: number;
  onOpen: (item: ContentItem) => void;
  onEdit?: (item: ContentItem) => void;
  onShare?: (item: ContentItem) => void;
  onDelete?: (item: ContentItem) => void;
  onToggleFavorite?: (item: ContentItem) => void;
  onDownload?: (item: ContentItem) => void;
  onCancel?: (item: ContentItem) => void;
  onRetry?: (item: ContentItem) => void;
  onTagClick?: (tag: string) => void;
}

export const ContentCard: React.FC<ContentCardProps> = ({
  item,
  viewMode,
  folder,
  index = 0,
  onOpen,
  onEdit,
  onShare,
  onDelete,
  onToggleFavorite,
  onDownload,
  onCancel,
  onRetry,
  onTagClick,
}) => {
  const kind = getContentKindInfo(item.contentType, item.fileType);
  const externalUrl = safeHttpUrl(item.source);
  const isOwner = item.isOwner;
  const isUnsettled =
    item.status === "queued" ||
    item.status === "processing" ||
    item.status === "cancelling";
  const canDownload = item.contentType === "file" && (!isOwner || item.status === "ready");
  const isDeleting = item.status === "deleting";

  const stop = (e: React.MouseEvent, fn?: () => void) => {
    e.stopPropagation();
    fn?.();
  };

  if (viewMode === "list") {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: Math.min(index * 0.02, 0.16) }}
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(item);
          }
        }}
        className={cn(
          "group surface-card surface-card-hover flex cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isDeleting && "pointer-events-none opacity-55",
        )}
      >
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
            kind.badgeBgClass,
          )}
        >
          <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
              {item.title}
            </h3>
            {isOwner && item.status && item.status !== "ready" && (
              <StatusBadge status={item.status} error={item.error} />
            )}
            {item.isPublic && (
              <Badge variant="outline" className="h-5 gap-1 border-primary/30 bg-primary/10 px-1.5 text-[10px] text-primary">
                <Globe className="h-2.5 w-2.5" /> Public
              </Badge>
            )}
            {!isOwner && item.owner?.name && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Users className="h-3 w-3" /> {item.owner.name}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono text-[11px]">{kind.label}</span>
            {folder && (
              <span className="inline-flex items-center gap-1">
                <FolderIcon className="h-3 w-3 text-primary/80" />
                {folder.name}
              </span>
            )}
            {item.size ? <span>{formatBytes(item.size)}</span> : null}
            <span>{formatRelativeTime(item.createdAt)}</span>
            {item.tags.slice(0, 3).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => stop(e, () => onTagClick?.(tag))}
                className="rounded bg-secondary/80 px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary"
              >
                #{tag}
              </button>
            ))}
            {item.tags.length > 3 && (
              <span className="text-[11px] text-muted-foreground">+{item.tags.length - 3}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isOwner && onToggleFavorite && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={item.isFavorite ? "Remove from favorites" : "Add to favorites"}
                  className={cn(
                    "h-8 w-8",
                    item.isFavorite ? "text-amber-400 hover:text-amber-300" : "opacity-60 group-hover:opacity-100",
                  )}
                  onClick={(e) => stop(e, () => onToggleFavorite(item))}
                >
                  <Star className={cn("h-4 w-4", item.isFavorite && "fill-current")} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{item.isFavorite ? "Unfavorite" : "Favorite"}</TooltipContent>
            </Tooltip>
          )}
          {externalUrl && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open external URL"
                  className="hidden h-8 w-8 sm:inline-flex"
                  onClick={(e) => {
                    e.stopPropagation();
                    window.open(externalUrl, "_blank", "noopener,noreferrer");
                  }}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Open source</TooltipContent>
            </Tooltip>
          )}
          {canDownload && onDownload && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Download file"
                  className="hidden h-8 w-8 sm:inline-flex"
                  onClick={(e) => stop(e, () => onDownload(item))}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Download</TooltipContent>
            </Tooltip>
          )}
          {isOwner && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="More actions"
                  className="h-8 w-8"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                {onEdit && (
                  <DropdownMenuItem onClick={() => onEdit(item)}>
                    <Edit3 className="mr-2 h-4 w-4" /> Edit details
                  </DropdownMenuItem>
                )}
                {onShare && (
                  <DropdownMenuItem onClick={() => onShare(item)}>
                    <Share2 className="mr-2 h-4 w-4" /> Share
                  </DropdownMenuItem>
                )}
                {isUnsettled && onCancel && item.status !== "cancelling" && (
                  <DropdownMenuItem onClick={() => onCancel(item)}>
                    <Ban className="mr-2 h-4 w-4" /> Cancel indexing
                  </DropdownMenuItem>
                )}
                {item.canRetry && onRetry && (
                  <DropdownMenuItem onClick={() => onRetry(item)}>
                    <RotateCcw className="mr-2 h-4 w-4" /> Retry indexing
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(item)}
                      className="text-destructive focus:bg-destructive/15 focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </motion.div>
    );
  }

  // Grid Card
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.03, 0.2) }}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(item);
        }
      }}
      className={cn(
        "group surface-card surface-card-hover flex cursor-pointer flex-col overflow-hidden p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isDeleting && "pointer-events-none opacity-55",
      )}
    >
      {/* Top bar: Type badge + Status / Favorite */}
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium",
              kind.badgeBgClass,
            )}
          >
            <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} className="h-3.5 w-3.5" />
            {kind.label}
          </span>
          {isOwner && item.status && item.status !== "ready" && (
            <StatusBadge status={item.status} error={item.error} />
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {isOwner && onToggleFavorite && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={item.isFavorite ? "Remove from favorites" : "Add to favorites"}
              className={cn(
                "h-7 w-7",
                item.isFavorite ? "text-amber-400 hover:text-amber-300" : "opacity-60 group-hover:opacity-100",
              )}
              onClick={(e) => stop(e, () => onToggleFavorite(item))}
            >
              <Star className={cn("h-3.5 w-3.5", item.isFavorite && "fill-current")} />
            </Button>
          )}
          {isOwner && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="More actions"
                  className="h-7 w-7"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                {onEdit && (
                  <DropdownMenuItem onClick={() => onEdit(item)}>
                    <Edit3 className="mr-2 h-4 w-4" /> Edit details
                  </DropdownMenuItem>
                )}
                {onShare && (
                  <DropdownMenuItem onClick={() => onShare(item)}>
                    <Share2 className="mr-2 h-4 w-4" /> Share
                  </DropdownMenuItem>
                )}
                {canDownload && onDownload && (
                  <DropdownMenuItem onClick={() => onDownload(item)}>
                    <Download className="mr-2 h-4 w-4" /> Download original
                  </DropdownMenuItem>
                )}
                {externalUrl && (
                  <DropdownMenuItem
                    onClick={() => window.open(externalUrl, "_blank", "noopener,noreferrer")}
                  >
                    <ExternalLink className="mr-2 h-4 w-4" /> Open URL
                  </DropdownMenuItem>
                )}
                {isUnsettled && onCancel && item.status !== "cancelling" && (
                  <DropdownMenuItem onClick={() => onCancel(item)}>
                    <Ban className="mr-2 h-4 w-4" /> Cancel indexing
                  </DropdownMenuItem>
                )}
                {item.canRetry && onRetry && (
                  <DropdownMenuItem onClick={() => onRetry(item)}>
                    <RotateCcw className="mr-2 h-4 w-4" /> Retry indexing
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(item)}
                      className="text-destructive focus:bg-destructive/15 focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Title & Description */}
      <h3 className="mb-1.5 line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
        {item.title}
      </h3>
      {item.description ? (
        <p className="mb-3 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {item.description}
        </p>
      ) : (
        <p className="mb-3 truncate font-mono text-[11px] text-muted-foreground/75">
          {item.source}
        </p>
      )}

      {/* Error callout if failed */}
      {isOwner && item.status === "failed" && item.error && (
        <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
          <p className="line-clamp-2">{item.error}</p>
        </div>
      )}

      {/* Tags */}
      {item.tags.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {item.tags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={(e) => stop(e, () => onTagClick?.(tag))}
              className="rounded-md border border-border/70 bg-secondary/60 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              #{tag}
            </button>
          ))}
          {item.tags.length > 4 && (
            <span className="self-center text-[11px] text-muted-foreground">
              +{item.tags.length - 4}
            </span>
          )}
        </div>
      )}

      {/* Footer Metadata & inline quick actions */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2.5 truncate">
          {folder && (
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <FolderIcon className="h-3 w-3 shrink-0 text-primary/80" />
              <span className="truncate">{folder.name}</span>
            </span>
          )}
          {!isOwner && item.owner?.name && (
            <span className="inline-flex items-center gap-1 truncate">
              <Users className="h-3 w-3 shrink-0" />
              {item.owner.name}
            </span>
          )}
          {item.isPublic && (
            <span className="inline-flex items-center gap-1 text-primary">
              <Globe className="h-3 w-3 shrink-0" />
              Public
            </span>
          )}
          {!folder && !item.isPublic && item.owner?.name == null && (
            <span>{item.size ? formatBytes(item.size) : formatRelativeTime(item.createdAt)}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isOwner && isUnsettled && item.status !== "cancelling" && onCancel && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={(e) => stop(e, () => onCancel(item))}
            >
              <Loader2 className="h-3 w-3 animate-spin" /> Cancel
            </Button>
          )}
          {isOwner && item.canRetry && onRetry && (
            <Button
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={(e) => stop(e, () => onRetry(item))}
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </Button>
          )}
          {!isUnsettled && !item.canRetry && (
            <span className="text-[11px]">{formatRelativeTime(item.createdAt)}</span>
          )}
        </div>
      </div>
    </motion.div>
  );
};
