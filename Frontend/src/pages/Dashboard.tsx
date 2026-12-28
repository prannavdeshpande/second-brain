import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Edit3,
  FileCode2,
  FileUp,
  Folder as FolderIcon,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  Library,
  Link2,
  List,
  Loader2,
  Network,
  Plus,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { ContentCard } from "@/components/common/ContentCard";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { useWorkspace } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, userApi } from "@/lib/api";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { UNSETTLED_STATUSES, type ActivityAction, type Folder } from "@/types/api";
import { cn } from "@/lib/utils";

const ACTIVITY_META: Record<ActivityAction, { label: string; icon: React.ElementType; color: string }> = {
  add_content: { label: "Added", icon: Plus, color: "text-emerald-400 bg-emerald-500/12" },
  edit_content: { label: "Updated", icon: Edit3, color: "text-indigo-400 bg-indigo-500/12" },
  delete_content: { label: "Deleted", icon: Trash2, color: "text-rose-400 bg-rose-500/12" },
  share_content: { label: "Shared", icon: Share2, color: "text-cyan-400 bg-cyan-500/12" },
  favorite_content: { label: "Favorited", icon: Star, color: "text-amber-400 bg-amber-500/12" },
};

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { folders, openAddContent, openCreateFolder } = useWorkspace();
  const actions = useContentActions();

  const [askInput, setAskInput] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const activityQuery = useQuery({
    queryKey: ["user-activity"],
    queryFn: async () => (await userApi.activity()).data,
  });

  const recentQuery = useQuery({
    queryKey: ["content", "recent"],
    queryFn: async () => (await contentApi.listMine({ page: 1, limit: 6 })).data,
    refetchInterval: (query) => {
      const items = query.state.data;
      if (!items) return false;
      return items.some((i) => i.status && UNSETTLED_STATUSES.has(i.status)) ? 4000 : false;
    },
  });

  const favoritesQuery = useQuery({
    queryKey: ["content", "favorites-preview"],
    queryFn: async () => (await contentApi.listMine({ favorite: true, page: 1, limit: 4 })).data,
  });

  const recentItems = recentQuery.data ?? [];
  const favoriteItems = favoritesQuery.data ?? [];
  const stats = statsQuery.data;
  const activities = activityQuery.data ?? [];
  const unsettledCount = recentItems.filter(
    (item) => item.status && UNSETTLED_STATUSES.has(item.status),
  ).length;

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = askInput.trim();
    if (!q) {
      navigate("/ask");
      return;
    }
    navigate(`/ask?q=${encodeURIComponent(q)}`);
  };

  const quotaLimit = user?.contentLimit ?? null;
  const quotaPercent = quotaLimit && stats ? Math.min(100, Math.round((stats.totalContents / quotaLimit) * 100)) : 0;

  return (
    <div className="space-y-8 pb-8">
      {/* Hero Greeting + AI Command Bar */}
      <section className="relative overflow-hidden rounded-2xl border border-border/80 bg-gradient-card p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-primary/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/4 h-56 w-56 rounded-full bg-accent/15 blur-3xl"
        />

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                <Sparkles className="h-3 w-3" /> Knowledge Command Center
              </p>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Welcome back, <span className="text-gradient">{firstName}</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Search semantically across your indexed knowledge, or capture something new.
              </p>
            </div>

            {unsettledCount > 0 && (
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/12 px-3 py-1.5 text-xs font-medium text-primary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Indexing {unsettledCount} item{unsettledCount === 1 ? "" : "s"} in background
              </div>
            )}
          </div>

          <form onSubmit={handleAskSubmit} className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Sparkles className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
              <Input
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Ask your brain a question — e.g., What were the key takeaways from my latest PDF?"
                className="h-11 rounded-xl border-border/90 bg-background/80 pl-10 pr-4 text-sm shadow-soft focus-visible:border-primary"
              />
            </div>
            <Button type="submit" variant="hero" size="lg" className="h-11 rounded-xl px-6">
              Ask AI
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <Button variant="glass" size="sm" onClick={() => openAddContent("file")}>
              <FileUp className="h-3.5 w-3.5 text-primary" /> Upload File
            </Button>
            <Button variant="glass" size="sm" onClick={() => openAddContent("url")}>
              <Link2 className="h-3.5 w-3.5 text-cyan-400" /> Import URL
            </Button>
            <Button variant="glass" size="sm" onClick={() => openAddContent("note")}>
              <FileCode2 className="h-3.5 w-3.5 text-violet-400" /> New Note
            </Button>
            <Button variant="glass" size="sm" onClick={openCreateFolder}>
              <FolderPlus className="h-3.5 w-3.5 text-amber-400" /> New Folder
            </Button>
            <Button variant="glass" size="sm" onClick={() => navigate("/graph")}>
              <Network className="h-3.5 w-3.5 text-emerald-400" /> Knowledge Graph
            </Button>
          </div>
        </div>
      </section>

      {/* Knowledge Statistics */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: "Total Knowledge",
            value: stats ? String(stats.totalContents) : null,
            sub: quotaLimit ? `${stats?.totalContents ?? 0} of ${quotaLimit} on ${user?.plan}` : "Unlimited plan",
            icon: Library,
            accent: "text-indigo-400 bg-indigo-500/12 border-indigo-500/25",
            progress: quotaLimit ? quotaPercent : null,
          },
          {
            label: "Favorites",
            value: stats ? String(stats.favorites) : null,
            sub: "Starred for quick access",
            icon: Star,
            accent: "text-amber-400 bg-amber-500/12 border-amber-500/25",
          },
          {
            label: "Shared Items",
            value: stats ? String(stats.shared) : null,
            sub: stats ? `${stats.public} public` : "—",
            icon: Users,
            accent: "text-cyan-400 bg-cyan-500/12 border-cyan-500/25",
          },
          {
            label: "Storage Used",
            value: stats ? formatBytes(stats.storageBytes) : null,
            sub: "Uploaded files",
            icon: HardDrive,
            accent: "text-violet-400 bg-violet-500/12 border-violet-500/25",
          },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: i * 0.04 }}
            className="surface-card flex flex-col justify-between p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
              <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg border", stat.accent)}>
                <stat.icon className="h-4 w-4" />
              </span>
            </div>
            {statsQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-3 w-24" />
              </div>
            ) : (
              <div>
                <p className="text-2xl font-bold tracking-tight tabular-nums">{stat.value ?? "0"}</p>
                <p className="mt-1 text-xs text-muted-foreground">{stat.sub}</p>
                {stat.progress !== null && stat.progress !== undefined && (
                  <Progress value={stat.progress} className="mt-2.5 h-1" />
                )}
              </div>
            )}
          </motion.div>
        ))}
      </section>

      {/* Main Split: Recently Added + Right Rail (Folders, Favorites, Activity) */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Left: Recently Added Content */}
        <section className="space-y-4 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Recently added</h2>
              <p className="text-xs text-muted-foreground">
                Your latest files, links, and notes
              </p>
            </div>
            <div className="flex items-center gap-2">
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
              <Button variant="ghost" size="sm" onClick={() => navigate("/library")}>
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {recentQuery.isLoading ? (
            <div className={viewMode === "grid" ? "grid gap-4 sm:grid-cols-2" : "space-y-3"}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className={viewMode === "grid" ? "h-48 rounded-xl" : "h-16 rounded-xl"} />
              ))}
            </div>
          ) : recentQuery.isError ? (
            <EmptyState
              icon={Activity}
              title="Could not load recent content"
              description={recentQuery.error instanceof Error ? recentQuery.error.message : "Check that the backend API is running."}
              action={
                <Button variant="outline" onClick={() => recentQuery.refetch()}>
                  Try again
                </Button>
              }
            />
          ) : recentItems.length === 0 ? (
            <EmptyState
              icon={Library}
              title="Your knowledge base is empty"
              description="Upload a PDF, paste a URL or YouTube link, or write a Markdown note to begin building your searchable Second Brain."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="hero" onClick={() => openAddContent("file")}>
                    <FileUp className="h-4 w-4" /> Upload file
                  </Button>
                  <Button variant="outline" onClick={() => openAddContent("url")}>
                    <Link2 className="h-4 w-4" /> Import URL
                  </Button>
                  <Button variant="outline" onClick={() => openAddContent("note")}>
                    <FileCode2 className="h-4 w-4" /> Write note
                  </Button>
                </div>
              }
            />
          ) : (
            <div className={viewMode === "grid" ? "grid gap-4 sm:grid-cols-2" : "space-y-2.5"}>
              {recentItems.map((item, idx) => (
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
                  onTagClick={(tag) => navigate(`/library?tag=${encodeURIComponent(tag)}`)}
                />
              ))}
            </div>
          )}

          {/* Collections / Folders overview */}
          <div className="pt-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Folders &amp; collections</h2>
                <p className="text-xs text-muted-foreground">Jump directly into a curated topic</p>
              </div>
              <Button variant="outline" size="sm" onClick={openCreateFolder}>
                <FolderPlus className="h-3.5 w-3.5" /> New folder
              </Button>
            </div>
            {folders.length === 0 ? (
              <div className="surface-card flex flex-col items-center justify-center px-6 py-8 text-center">
                <FolderIcon className="mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-medium">No folders yet</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Group related documents and notes into folders.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {folders.slice(0, 6).map((folder) => (
                  <button
                    key={folder._id}
                    type="button"
                    onClick={() => navigate(`/library?folder=${folder._id}`)}
                    className="surface-card surface-card-hover flex items-center gap-3 p-4 text-left"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                      <FolderIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{folder.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {folder.itemCount} item{folder.itemCount === 1 ? "" : "s"}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Rail: Favorites + Recent Activity */}
        <aside className="space-y-6">
          {/* Favorites */}
          <div className="surface-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                Favorites
              </h3>
              <button
                type="button"
                onClick={() => navigate("/library?favorite=true")}
                className="text-xs font-medium text-primary hover:underline"
              >
                See all
              </button>
            </div>
            {favoriteItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
                Star items in your library to pin them here.
              </p>
            ) : (
              <div className="space-y-1.5">
                {favoriteItems.map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => actions.openDetail(item)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-secondary/70"
                  >
                    <span className="truncate text-sm font-medium text-foreground">{item.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Activity */}
          <div className="surface-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-primary" />
                Recent activity
              </h3>
              <button
                type="button"
                onClick={() => navigate("/settings?tab=activity")}
                className="text-xs font-medium text-primary hover:underline"
              >
                History
              </button>
            </div>
            {activityQuery.isLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 rounded-lg" />
                ))}
              </div>
            ) : activities.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">
                Your recent uploads, edits, and shares will appear here.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {activities.slice(0, 8).map((entry) => {
                  const meta = ACTIVITY_META[entry.action] || ACTIVITY_META.edit_content;
                  const Icon = meta.icon;
                  return (
                    <li key={entry._id} className="flex items-start gap-2.5">
                      <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md", meta.color)}>
                        <Icon className="h-3 w-3" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-foreground">
                          <span className="font-medium">{meta.label}</span>{" "}
                          <span className="text-muted-foreground">{entry.title || "an item"}</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground/80">
                          {formatRelativeTime(entry.createdAt)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Top Tags */}
          {stats && stats.tags.length > 0 && (
            <div className="surface-card p-5">
              <h3 className="mb-3 text-sm font-semibold">Top tags</h3>
              <div className="flex flex-wrap gap-1.5">
                {stats.tags.map((tag) => (
                  <button
                    key={tag.name}
                    type="button"
                    onClick={() => navigate(`/library?tag=${encodeURIComponent(tag.name)}`)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                  >
                    <span>#{tag.name}</span>
                    <span className="text-[10px] tabular-nums opacity-70">{tag.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Shared Drawers & Dialogs */}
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

export default Dashboard;
