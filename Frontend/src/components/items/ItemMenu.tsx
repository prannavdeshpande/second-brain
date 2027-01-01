import React from "react";
import { useNavigate } from "react-router-dom";
import { Ban, Download, Eye, Highlighter, MessageSquare, MoreHorizontal, Pencil, RotateCcw, Share2, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UNSETTLED_STATUSES, type ContentItem } from "@/types/api";

type Action = (item: ContentItem) => void;
export interface ItemActions {
  onEdit?: Action;
  onShare?: Action;
  onDelete?: Action;
  onToggleFavorite?: Action;
  onDownload?: Action;
  onCancel?: Action;
  onRetry?: Action;
}

/** Everything that can be done with an item, the same wherever it is shown. */
export const ItemMenu: React.FC<ItemActions & { item: ContentItem; className?: string }> = ({ item, className, ...on }) => {
  const navigate = useNavigate();
  const { isOwner, status } = item;
  const ready = !status || status === "ready";
  const busy = Boolean(status && UNSETTLED_STATUSES.has(status));
  const choices = [
    { label: "Open", icon: Eye, run: () => navigate(`/view/${item._id}`) },
    isOwner && ready && { label: "Read and highlight", icon: Highlighter, run: () => navigate(`/library/${item._id}`) },
    isOwner && ready && { label: "Ask about it", icon: MessageSquare, run: () => navigate(`/ask?about=${item._id}`) },
    isOwner && on.onToggleFavorite && { label: item.isFavorite ? "Remove from favorites" : "Add to favorites", icon: Star, run: () => on.onToggleFavorite?.(item) },
    isOwner && on.onEdit && { label: "Edit details", icon: Pencil, run: () => on.onEdit?.(item) },
    isOwner && on.onShare && { label: "Share", icon: Share2, run: () => on.onShare?.(item) },
    item.contentType === "file" && ready && on.onDownload && { label: "Download", icon: Download, run: () => on.onDownload?.(item) },
    isOwner && busy && status !== "cancelling" && on.onCancel && { label: "Stop reading it", icon: Ban, run: () => on.onCancel?.(item) },
    isOwner && item.canRetry && on.onRetry && { label: "Try again", icon: RotateCcw, run: () => on.onRetry?.(item) },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Options for ${item.title}`} className={className}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {choices.map((choice) => choice && (
          <DropdownMenuItem key={choice.label} onSelect={choice.run}>
            <choice.icon className="mr-2 h-4 w-4 text-muted-foreground" /> {choice.label}
          </DropdownMenuItem>
        ))}
        {isOwner && on.onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => on.onDelete?.(item)} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" /> Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
