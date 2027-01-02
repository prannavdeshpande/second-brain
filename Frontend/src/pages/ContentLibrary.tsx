import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, LayoutGrid, List, Search, SlidersHorizontal, Star } from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { ItemCard, ItemRow, Masonry } from "@/components/items/ItemCard";
import { itemActions, ItemDialogs } from "@/components/items/ItemDialogs";
import { useWorkspace } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useColumns } from "@/hooks/useColumns";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, userApi } from "@/lib/api";
import { UNSETTLED_STATUSES, type Folder } from "@/types/api";
import { cn } from "@/lib/utils";

type LibraryTab = "mine" | "shared" | "public";

const TABS: Array<{ id: LibraryTab; label: string }> = [
  { id: "mine", label: "Mine" },
  { id: "shared", label: "Shared with me" },
  { id: "public", label: "Public" },
];

const TYPE_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "url", label: "Web pages" },
  { value: "youtube", label: "YouTube" },
  { value: "twitter", label: "X posts" },
  { value: "instagram", label: "Instagram" },
  { value: "file", label: "All files" },
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "Word" },
  { value: "pptx", label: "Slides" },
  { value: "xlsx", label: "Excel" },
  { value: "md", label: "Notes" },
];
const VIEW = "sb_library_view";

const PAGE_LIMIT = 24;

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
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    const saved = window.localStorage.getItem(VIEW);
    // Cards one below the other make a phone scroll for ever.
    return saved === "grid" || saved === "list" ? saved : window.innerWidth < 640 ? "list" : "grid";
  });
  const changeView = (mode: "grid" | "list") => {
    setViewMode(mode);
    window.localStorage.setItem(VIEW, mode);
  };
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

  const availableTags = useMemo(() => {
    const fromStats = (statsQuery.data?.tags ?? []).map((t) => t.name);
    const fromItems = items.flatMap((i) => i.tags);
    return Array.from(new Set([...(tagFilter ? [tagFilter] : []), ...fromStats, ...fromItems])).sort();
  }, [statsQuery.data?.tags, items, tagFilter]);

  const columns = useColumns();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const title = activeFolder ? activeFolder.name : folderFilter === "none" ? "Without a folder" : "Library";
  const known = listQuery.data !== undefined;
  const View = viewMode === "grid" ? ItemCard : ItemRow;

  const filters = (
    <>
      <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
        <SelectTrigger aria-label="Type" className="w-full sm:w-32"><SelectValue /></SelectTrigger>
        <SelectContent>{TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
      {availableTags.length > 0 && (
        <Select value={tagFilter || "all"} onValueChange={(v) => { setTagFilter(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger aria-label="Tag" className="w-full sm:w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All tags</SelectItem>
            {availableTags.map((tag) => <SelectItem key={tag} value={tag}>#{tag}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {tab === "mine" && (
        <>
          <Select value={folderFilter} onValueChange={(v) => { setFolderFilter(v); setPage(1); }}>
            <SelectTrigger aria-label="Folder" className="w-full sm:w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All folders</SelectItem>
              <SelectItem value="none">Without a folder</SelectItem>
              {folders.map((folder) => <SelectItem key={folder._id} value={folder._id}>{folder.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant={favoriteOnly ? "secondary" : "outline"} title="Favorites" className="sm:px-3 xl:px-4" aria-pressed={favoriteOnly} onClick={() => { setFavoriteOnly((on) => !on); setPage(1); }}>
            <Star className={cn("h-4 w-4", favoriteOnly && "fill-primary text-primary")} /> <span className="sm:sr-only xl:not-sr-only">Favorites</span>
          </Button>
        </>
      )}
    </>
  );

  return (
    <div className="space-y-5 pb-8">
      <header className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <h1 dir="auto" className="text-3xl">
          {title}
          {known && <span className="ml-3 font-sans text-base font-normal tabular-nums text-subtle-foreground">{total.toLocaleString()}</span>}
        </h1>
        {!activeFolder && (
          <div role="group" aria-label="Whose items" className="-ml-3 flex sm:ml-0">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => { setTab(id); setPage(1); }}
                className={cn("h-9 rounded px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", tab === id ? "font-medium text-foreground" : "text-subtle-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-40">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search this list" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Title, description or tag" className="pl-9" />
        </div>
        <Button variant="outline" className="sm:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((on) => !on)}>
          <SlidersHorizontal className="h-4 w-4" /> Filter
        </Button>
        <div className={cn("w-full gap-2 sm:contents", filtersOpen ? "grid grid-cols-2" : "hidden")}>{filters}</div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={viewMode === "grid" ? "Show as a list" : "Show as cards"}
          onClick={() => changeView(viewMode === "grid" ? "list" : "grid")}
        >
          {viewMode === "grid" ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
        </Button>
        {hasFilters && <Button variant="ghost" onClick={clearFilters}>Clear</Button>}
      </div>

      {listQuery.isError ? (
        <EmptyState
          title="Your library could not be loaded"
          description={listQuery.error instanceof Error ? listQuery.error.message : "Something went wrong."}
          action={<Button variant="outline" onClick={() => void listQuery.refetch()}>Try again</Button>}
        />
      ) : !known ? (
        <LibrarySkeleton columns={viewMode === "grid" ? columns : 0} />
      ) : items.length === 0 ? (
        <EmptyState
          {...(hasFilters && !activeFolder
            ? { title: "Nothing matches", description: "This looks in titles, descriptions and tags. To search inside everything, ask a question instead." }
            : tab === "shared"
              ? { title: "Nothing shared with you yet", description: "When someone shares an item with your email address, it appears here." }
              : tab === "public"
                ? { title: "Nothing public yet", description: "Items that people make public appear here for everyone who is signed in." }
                : activeFolder
                  ? { title: "This folder is empty", description: "Save something here, or move items in from their menu." }
                  : { title: "Your library is empty", description: "Save a link, a file or a note to begin." })}
          action={hasFilters && !activeFolder ? (
            <Button variant="outline" onClick={clearFilters}>Show everything</Button>
          ) : tab === "mine" ? (
            <Button onClick={() => openAddContent("url", activeFolder?._id ?? null)}>Save something</Button>
          ) : undefined}
        />
      ) : (
        <>
          {(() => {
            const shown = items.map((item) => (
              <View key={item._id} item={item} folderName={activeFolder ? undefined : folderMap.get(item.folder ?? "")?.name} onOpen={actions.openDetail} {...itemActions(actions)} />
            ));
            return viewMode === "grid" ? <Masonry columns={columns}>{shown}</Masonry> : <div>{shown}</div>;
          })()}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-center gap-3 pt-4">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /> Newer</Button>
              <span className="text-sm tabular-nums text-muted-foreground">{page} of {pages}</span>
              <Button variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Older <ChevronRight className="h-4 w-4" /></Button>
            </nav>
          )}
        </>
      )}
      <ItemDialogs actions={actions} />
    </div>
  );
};

/** The shape of what is coming, so the page doesn't jump. */
const LibrarySkeleton: React.FC<{ columns: number }> = ({ columns }) => (columns ? (
  <Masonry columns={columns}>
    {Array.from({ length: columns * 2 }, (_, i) => (
      <div key={i} className="surface-card overflow-hidden">
        {i % 3 !== 1 && <Skeleton className="h-40 rounded-none" />}
        <div className="space-y-3 p-4"><Skeleton className="h-5 w-4/5" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/5" /></div>
      </div>
    ))}
  </Masonry>
) : (
  <div>
    {Array.from({ length: 8 }, (_, i) => (
      <div key={i} className="flex items-center gap-3 border-b border-border py-2.5"><Skeleton className="h-12 w-12" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-1/4" /></div></div>
    ))}
  </div>
));

export default ContentLibrary;
