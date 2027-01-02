import React from "react";
import { Star } from "lucide-react";
import { StatusBadge } from "@/components/common/StatusBadge";
import { ItemCover, ItemThumb, mayHavePicture, TitleCover } from "@/components/items/ItemCover";
import { ItemMenu, type ItemActions } from "@/components/items/ItemMenu";
import { formatRelativeTime, itemLines, kindLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ContentItem } from "@/types/api";

interface ItemViewProps extends ItemActions {
  item: ContentItem;
  folderName?: string;
  onOpen: (item: ContentItem) => void;
}

const Meta: React.FC<Pick<ItemViewProps, "item" | "folderName">> = ({ item, folderName }) => {
  const { status, isOwner } = item;
  if (isOwner && status && status !== "ready") return <StatusBadge status={status} stage={item.stage} error={item.error} />;
  const parts = [
    kindLabel(item),
    isOwner ? folderName : item.owner?.name,
    item.highlightCount && `${item.highlightCount} highlight${item.highlightCount === 1 ? "" : "s"}`,
    item.isPublic && isOwner && "Public",
    formatRelativeTime(item.createdAt),
  ].filter(Boolean);
  return <p className="truncate text-sm text-subtle-foreground">{parts.join(" · ")}</p>;
};

/** Covers the card, so all of it can be pressed while the menu on top stays its own button. */
const OpenButton: React.FC<Pick<ItemViewProps, "item" | "onOpen">> = ({ item, onOpen }) => (
  <button
    type="button"
    dir="auto"
    onClick={() => onOpen(item)}
    className="line-clamp-2 max-w-full text-left font-semibold [overflow-wrap:anywhere] outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
  >
    {item.title}
  </button>
);

/** A card shows what is in the item: its picture, what the person highlighted, or how it begins. */
export const ItemCard: React.FC<ItemViewProps> = ({ item, folderName, onOpen, ...actions }) => {
  const lines = itemLines(item);
  const picture = mayHavePicture(item);
  const title = <h3><OpenButton item={item} onOpen={onOpen} /></h3>;
  const bare = !picture && !item.highlight && !lines;
  return (
    <article className="surface-card surface-card-hover group relative overflow-hidden">
      {picture ? <ItemCover item={item} className="h-40 border-b border-border" /> : bare && <TitleCover id={item._id} title={title} className="min-h-32" />}
      <div className={cn("space-y-2 px-4", bare ? "py-3" : "py-4")}>
        {item.highlight && (
          <p dir="auto" className="line-clamp-5 font-headline text-xl font-medium">
            <mark className="box-decoration-clone bg-highlight px-0.5 text-highlight-foreground">{item.highlight}</mark>
          </p>
        )}
        {!bare && title}
        {lines && !item.highlight && (
          <p dir="auto" className={cn("break-words text-muted-foreground", picture ? "line-clamp-2" : "line-clamp-5")}>{lines}</p>
        )}
        <div className="flex h-6 items-center gap-1">
          <div className="min-w-0 flex-1"><Meta item={item} folderName={folderName} /></div>
          {item.isFavorite && <Star aria-label="Favorite" className="h-3.5 w-3.5 shrink-0 fill-primary text-primary" />}
          <ItemMenu
            item={item}
            {...actions}
            className="relative -mr-2 h-8 w-8 shrink-0 data-[state=open]:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
          />
        </div>
      </div>
    </article>
  );
};

/** The same as one line, for scanning many. */
export const ItemRow: React.FC<ItemViewProps> = ({ item, folderName, onOpen, ...actions }) => (
  <article className="group relative flex items-center gap-3 border-b border-border py-2.5 last:border-0">
    <ItemThumb item={item} className="h-12 w-12" />
    <div className="min-w-0 flex-1">
      <h3 className="flex min-w-0"><OpenButton item={item} onOpen={onOpen} /></h3>
      <Meta item={item} folderName={folderName} />
    </div>
    {item.isFavorite && <Star aria-label="Favorite" className="h-3.5 w-3.5 shrink-0 fill-primary text-primary" />}
    <ItemMenu item={item} {...actions} className="relative h-10 w-10 shrink-0 sm:h-8 sm:w-8" />
  </article>
);

/** Cards of different heights without gaps, in reading order from left to right. */
export const Masonry: React.FC<{ columns: number; children: React.ReactNode }> = ({ columns, children }) => {
  const all = React.Children.toArray(children);
  return (
    <div className="grid items-start gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} className="grid gap-4">{all.filter((_, i) => i % columns === c)}</div>
      ))}
    </div>
  );
};
