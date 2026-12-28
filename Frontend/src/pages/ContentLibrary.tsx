import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Folder as FolderIcon,
  Globe,
  LayoutGrid,
  Library,
  List,
  Plus,
  Search,
  Star,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ContentCard } from "@/components/common/ContentCard";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { useWorkspace } from "@/components/layout/AppLayout";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, userApi } from "@/lib/api";
import { UNSETTLED_STATUSES, type Folder } from "@/types/api";
import { cn } from "@/lib/utils";

type LibraryTab = "mine" | "shared" | "public";

const TYPE_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "DOCX" },
  { value: "md", label: "Markdown" },
  { value: "txt", label: "Text" },
  { value: "youtube", label: "YouTube" },
  { value: "twitter", label: "X / Twitter" },
  { value: "instagram", label: "Instagram" },
  { value: "url", label: "Web URL" },
];

const PAGE_LIMIT = 18;

const ContentLibrary: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { folders, openAddContent } = useWorkspace();
  const actions = useContentActions();

  const initialTab = (searchParams.get("tab") as LibraryTab) || "mine";
  const [tab, setTab] = useState<LibraryTab>(
    ["mine", "shared", "public"].includes(initialTab) ? initialTab : "mine",
  );
  const [searchInput, setSearchInput] = useState(searchParams.get("q") || "");
  const [debouncedQ, setDebouncedQ] = useState(searchInput);
  const [typeFilter, setTypeFilter] = useState(searchParams.get("type") || "all");
  const [tagFilter, setTagFilter] = useState(searchParams.get("tag") || "");
  const [folderFilter, setFolderFilter] = useState(searchParams.get("folder") || "all");
  const [favoriteOnly, setFavoriteOnly] = useState(searchParams.get("favorite") === "true");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);

  // Sync folder/tag/favorite when navigated from sidebar or dashboard
  useEffect(() => {
    const f = searchParams.get("folder");
    const t = searchParams.get("tag");
    const fav = searchParams.get("favorite");
    const tb = searchParams.get("tab") as LibraryTab | null;
    if (f !== null) {
      setFolderFilter(f || "all");
      setTab("mine");
      setPage(1);
    } else if (folderFilter !== "all" && !searchParams.has("folder")) {
      // Keep explicit user filter unless URL cleared via nav click
      setFolderFilter("all");
    }
    if (t !== null) {
      setTagFilter(t);
      setPage(1);
    }
    if (fav !== null) {
      setFavoriteOnly(fav === "true");
      setTab("mine");
      setPage(1);
    }
    if (tb && ["mine", "shared", "public"].includes(tb)) {
      setTab(tb);
      setPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const queryParams = useMemo(
    () => ({
      q: debouncedQ || undefined,
      tag: tagFilter || undefined,
      type: typeFilter !== "all" ? typeFilter : undefined,
      folder: tab === "mine" && folderFilter !== "all" ? folderFilter : undefined,
      favorite: tab === "mine" && favoriteOnly ? true : undefined,
      page,
      limit: PAGE_LIMIT,
    }),
    [debouncedQ, tagFilter, typeFilter, tab, folderFilter, favoriteOnly, page],
  );

  const listQuery = useQuery({
    queryKey: ["content", tab, queryParams],
    queryFn: async () => {
      if (tab === "shared") return contentApi.listShared(queryParams);
      if (tab === "public") return contentApi.listPublic(queryParams);
      return contentApi.listMine(queryParams);
    },
    refetchInterval: (query) => {
      if (tab !== "mine") return false;
      const items = query.state.data?.data;
      if (!items) return false;
      return items.some((i) => i.status && UNSETTLED_STATUSES.has(i.status)) ? 4000 : false;
    },
  });

  const items = useMemo(() => listQuery.data?.data ?? [], [listQuery.data?.data]);
  const total = listQuery.data?.total ?? 0;
  const pages = listQuery.data?.pages ?? 1;
  const activeFolder = folderFilter !== "all" && folderFilter !== "none" ? folderMap.get(folderFilter) : null;

  const hasFilters = Boolean(
    debouncedQ || tagFilter || typeFilter !== "all" || folderFilter !== "all" || favoriteOnly,
  );

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedQ("");
    setTagFilter("");
    setTypeFilter("all");
    setFolderFilter("all");
    setFavoriteOnly(false);
    setPage(1);
    setSearchParams(tab !== "mine" ? { tab } : {});
  };

  const handleTagClick = (tag: string) => {
    const next = tagFilter === tag ? "" : tag;
    setTagFilter(next);
    setPage(1);
  };

  const availableTags = useMemo(() => {
    const fromStats = (statsQuery.data?.tags ?? []).map((t) => t.name);
    const fromItems = items.flatMap((i) => i.tags);
    return Array.from(new Set([...(tagFilter ? [tagFilter] : []), ...fromStats, ...fromItems])).slice(0, 14);
  }, [statsQuery.data?.tags, items, tagFilter]);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {activeFolder ? (
              <>
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => {
                    setFolderFilter("all");
                    setSearchParams({});
                  }}
                >
                  Library
                </button>
                <span>/</span>
                <span className="inline-flex items-center gap-1 font-medium text-primary">
                  <FolderIcon className="h-3.5 w-3.5" />
                  {activeFolder.name}
                </span>
              </>
            ) : folderFilter === "none" ? (
              <>
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => {
                    setFolderFilter("all");
                    setSearchParams({});
                  }}
                >
                  Library
                </button>
                <span>/</span>
                <span className="font-medium text-primary">Unfiled</span>
              </>
            ) : (
              <span>Knowledge Repository</span>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {activeFolder ? activeFolder.name : "Content Library"}
          </h1>
        </div>

        <Button
          variant="hero"
          onClick={() => openAddContent("file", activeFolder ? activeFolder._id : null)}
        >
          <Plus className="h-4 w-4" />
          Add Content
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as LibraryTab);
            setPage(1);
          }}
        >
          <TabsList className="bg-secondary/60">
            <TabsTrigger value="mine" className="gap-1.5">
              <Library className="h-3.5 w-3.5" /> My Content
            </TabsTrigger>
            <TabsTrigger value="shared" className="gap-1.5">
              <Users className="h-3.5 w-3.5" /> Shared with me
            </TabsTrigger>
            <TabsTrigger value="public" className="gap-1.5">
              <Globe className="h-3.5 w-3.5" /> Public
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="tabular-nums">
            {total} item{total === 1 ? "" : "s"}
          </Badge>
          <div className="flex rounded-lg border border-border bg-secondary/50 p-0.5">
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7"
              aria-label="Grid view"
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7"
              aria-label="List view"
              onClick={() => setViewMode("list")}
            >
              <List className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="surface-card space-y-3 p-4">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter by title, description, or tag..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Select
              value={typeFilter}
              onValueChange={(v) => {
                setTypeFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                {TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {tab === "mine" && (
              <>
                <Select
                  value={folderFilter}
                  onValueChange={(v) => {
                    setFolderFilter(v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Folder" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All folders</SelectItem>
                    <SelectItem value="none">Unfiled only</SelectItem>
                    {folders.map((folder) => (
                      <SelectItem key={folder._id} value={folder._id}>
                        {folder.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  variant={favoriteOnly ? "default" : "outline"}
                  size="default"
                  onClick={() => {
                    setFavoriteOnly((prev) => !prev);
                    setPage(1);
                  }}
                  className={cn(favoriteOnly && "bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30")}
                >
                  <Star className={cn("h-4 w-4", favoriteOnly && "fill-current")} />
                  Favorites
                </Button>
              </>
            )}

            {hasFilters && (
              <Button variant="ghost" size="default" onClick={clearFilters}>
                <X className="h-4 w-4" /> Clear
              </Button>
            )}
          </div>
        </div>

        {/* Tag chips */}
        {availableTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Tags:
            </span>
            {availableTags.map((tag) => {
              const active = tagFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleTagClick(tag)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs transition-colors",
                    active
                      ? "border-primary/50 bg-primary/20 text-primary"
                      : "border-border bg-secondary/40 text-muted-foreground hover:border-primary/30 hover:text-foreground",
                  )}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Results */}
      {listQuery.isLoading ? (
        <div className={viewMode === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "space-y-2.5"}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className={viewMode === "grid" ? "h-48 rounded-xl" : "h-16 rounded-xl"} />
          ))}
        </div>
      ) : listQuery.isError ? (
        <EmptyState
          icon={Library}
          title="Unable to load content"
          description={listQuery.error instanceof Error ? listQuery.error.message : "Something went wrong."}
          action={
            <Button variant="outline" onClick={() => listQuery.refetch()}>
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={tab === "shared" ? Users : tab === "public" ? Globe : Library}
          title={
            hasFilters
              ? "No matching items"
              : tab === "shared"
                ? "Nothing shared with you yet"
                : tab === "public"
                  ? "No public content yet"
                  : "No items in this view"
          }
          description={
            hasFilters
              ? "Try broadening your search query or clearing active filters."
              : tab === "shared"
                ? "When other users share knowledge items with your email, they'll appear here."
                : tab === "public"
                  ? "Publicly shared items from the community appear here once indexed."
                  : "Add a file, import a URL, or write a Markdown note to get started."
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear all filters
              </Button>
            ) : tab === "mine" ? (
              <Button variant="hero" onClick={() => openAddContent("file", activeFolder?._id ?? null)}>
                <Plus className="h-4 w-4" /> Add content
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className={viewMode === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "space-y-2.5"}>
            {items.map((item, idx) => (
              <ContentCard
                key={item._id}
                item={item}
                index={idx}
                viewMode={viewMode}
                folder={item.folder ? folderMap.get(item.folder) || null : null}
                onOpen={actions.openDetail}
                onEdit={actions.setEditingItem}
                onShare={actions.setSharingItem}
                onDelete={actions.setDeletingItem}
                onToggleFavorite={actions.handleToggleFavorite}
                onDownload={actions.handleDownload}
                onCancel={actions.handleCancel}
                onRetry={actions.handleRetry}
                onTagClick={handleTagClick}
              />
            ))}
          </div>

          {/* Pagination */}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <span className="text-xs tabular-nums text-muted-foreground">
                Page <strong className="text-foreground">{page}</strong> of {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </>
      )}

      {/* Drawers & Dialogs */}
      <ContentDetailDrawer
        item={actions.selectedItem}
        open={actions.detailOpen}
        onOpenChange={actions.setDetailOpen}
        folder={actions.selectedItem?.folder ? folderMap.get(actions.selectedItem.folder) || null : null}
        onEdit={(item) => {
          actions.setDetailOpen(false);
          actions.setEditingItem(item);
        }}
        onShare={(item) => actions.setSharingItem(item)}
        onDelete={(item) => actions.setDeletingItem(item)}
        onToggleFavorite={actions.handleToggleFavorite}
        onDownload={actions.handleDownload}
        onCancel={actions.handleCancel}
        onRetry={actions.handleRetry}
      />

      <EditContentDialog
        open={Boolean(actions.editingItem)}
        onOpenChange={(next) => !next && actions.setEditingItem(null)}
        content={actions.editingItem}
        folders={folders}
        onSaved={actions.syncUpdatedItem}
      />

      <ShareContentDialog
        open={Boolean(actions.sharingItem)}
        onOpenChange={(next) => !next && actions.setSharingItem(null)}
        item={actions.sharingItem}
        onUpdated={actions.syncUpdatedItem}
      />

      <ConfirmDialog
        open={Boolean(actions.deletingItem)}
        onOpenChange={(next) => !next && actions.setDeletingItem(null)}
        title={`Delete "${actions.deletingItem?.title || "item"}"?`}
        description="This permanently removes the item and its indexed vectors from your Second Brain."
        confirmLabel="Delete"
        destructive
        loading={actions.deleteBusy}
        onConfirm={actions.confirmDelete}
      />
    </div>
  );
};

export default ContentLibrary;
