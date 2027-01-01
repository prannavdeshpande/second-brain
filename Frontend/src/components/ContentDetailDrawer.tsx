import React from "react";
import { Link } from "react-router-dom";
import { Highlighter, MessageSquare, Star } from "lucide-react";
import { AiSummary } from "@/components/AiSummary";
import { StatusBadge } from "@/components/common/StatusBadge";
import { FilePreview } from "@/components/ItemPreview";
import { ItemMenu, type ItemActions } from "@/components/items/ItemMenu";
import { SavedLink } from "@/components/LinkPreview";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatBytes, formatDate, kindLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ContentItem, Folder } from "@/types/api";

interface ContentDetailDrawerProps extends ItemActions {
  item: ContentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder?: Folder | null;
}

const Fact: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <div className="flex gap-4 py-2">
    <dt className="w-24 shrink-0 text-subtle-foreground">{name}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </div>
);

/** An item at a glance: what it says first, then what it is. */
export const ContentDetailDrawer: React.FC<ContentDetailDrawerProps> = ({ item, open, onOpenChange, folder, ...actions }) => {
  if (!item) return null;
  const { isOwner, status } = item;
  const ready = !status || status === "ready";
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <header className="space-y-4 p-6 pb-5">
          <div className="space-y-1 pr-8">
            <SheetDescription className="text-sm text-subtle-foreground">{kindLabel(item)}</SheetDescription>
            <SheetTitle dir="auto" className="break-words font-headline text-2xl">{item.title}</SheetTitle>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild><Link to={`/view/${item._id}`}>Open</Link></Button>
            {isOwner && ready && (
              <>
                <Button variant="outline" asChild><Link to={`/library/${item._id}`}><Highlighter className="h-4 w-4" /> Highlight</Link></Button>
                <Button variant="outline" asChild><Link to={`/ask?about=${item._id}`}><MessageSquare className="h-4 w-4" /> Ask</Link></Button>
              </>
            )}
            <span className="flex-1" />
            {isOwner && actions.onToggleFavorite && (
              <Button variant="ghost" size="icon" aria-pressed={Boolean(item.isFavorite)} aria-label="Favorite" onClick={() => actions.onToggleFavorite?.(item)}>
                <Star className={cn("h-4 w-4", item.isFavorite && "fill-primary text-primary")} />
              </Button>
            )}
            <ItemMenu item={item} {...actions} />
          </div>
          {isOwner && !ready && <StatusBadge status={status} stage={item.stage} />}
          {isOwner && status === "failed" && item.error && (
            <div className="space-y-3 rounded-lg border border-destructive p-4">
              <p>{item.error}</p>
              {item.canRetry && <Button variant="outline" size="sm" onClick={() => actions.onRetry?.(item)}>Try again</Button>}
            </div>
          )}
        </header>

        <div className="flex-1 space-y-7 border-t border-border p-6">
          {item.highlight && (
            <section className="space-y-2">
              <h3 className="text-sm text-subtle-foreground">You highlighted</h3>
              <p dir="auto" className="font-headline text-xl font-medium">
                <mark className="box-decoration-clone bg-highlight px-0.5 text-highlight-foreground">{item.highlight}</mark>
              </p>
              {(item.highlightCount ?? 0) > 1 && (
                <Link to={`/library/${item._id}`} className="text-sm text-muted-foreground underline underline-offset-4">All {item.highlightCount} highlights</Link>
              )}
            </section>
          )}
          {isOwner && ready && <AiSummary key={item._id} item={item} />}
          {item.description && <p dir="auto" className="max-w-prose whitespace-pre-wrap break-words">{item.description}</p>}
          {item.contentType !== "file" ? (
            <SavedLink key={item._id} item={item} />
          ) : ready && (
            <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-border p-3"><FilePreview key={item._id} item={item} /></div>
          )}
          <dl className="divide-y divide-border border-y border-border text-sm">
            {folder && <Fact name="Folder"><Link to={`/library?folder=${folder._id}`} className="underline underline-offset-4">{folder.name}</Link></Fact>}
            {item.tags.length > 0 && <Fact name="Tags">{item.tags.map((tag) => `#${tag}`).join("  ")}</Fact>}
            <Fact name="Source">{item.source}</Fact>
            <Fact name="Saved">{formatDate(item.createdAt)}</Fact>
            {item.size ? <Fact name="Size">{formatBytes(item.size)}</Fact> : null}
            {!isOwner && item.owner?.name && <Fact name="From">{item.owner.name}</Fact>}
            {isOwner && <Fact name="Who can see it">{item.isPublic ? "Everyone who is signed in" : item.sharedWith?.length ? `You and ${item.sharedWith.length} more` : "Only you"}</Fact>}
          </dl>
        </div>
      </SheetContent>
    </Sheet>
  );
};
