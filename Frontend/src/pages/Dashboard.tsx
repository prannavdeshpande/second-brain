import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  ChevronRight,
  Edit3,
  Edit,
  FileCode2,
  Link2,
  Loader2,
  Plus,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { useWorkspace } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, searchApi, userApi } from "@/lib/api";
import { formatBytes, formatRelativeTime, getContentKindInfo } from "@/lib/format";
import { UNSETTLED_STATUSES, type ActivityAction, type ContentItem, type Folder } from "@/types/api";
import { cn } from "@/lib/utils";

type RecentFilter = "all" | "pdf" | "web" | "note";

const FOLDER_DOT_COLORS = [
  "bg-primary-container",
  "bg-secondary-accent",
  "bg-tertiary",
  "bg-border-strong",
];

const ACTIVITY_META: Record<ActivityAction, { label: string; icon: React.ElementType }> = {
  add_content: { label: "Added", icon: Plus },
  edit_content: { label: "Updated", icon: Edit3 },
  delete_content: { label: "Deleted", icon: Trash2 },
  share_content: { label: "Shared", icon: Share2 },
  favorite_content: { label: "Favorited", icon: Star },
};

function matchesRecentFilter(item: ContentItem, filter: RecentFilter): boolean {
  if (filter === "all") return true;
  const ext = (item.fileType || "").toLowerCase();
  if (filter === "pdf") return ext === "pdf";
  if (filter === "web") {
    return (
      item.contentType === "url" ||
      item.contentType === "youtube" ||
      item.contentType === "twitter" ||
      item.contentType === "instagram"
    );
  }
  if (filter === "note") return ext === "md" || ext === "txt" || ext === "docx";
  return true;
}

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { folders, openAddContent, openCreateFolder } = useWorkspace();
  const actions = useContentActions();

  const [askInput, setAskInput] = useState("");
  const [recentFilter, setRecentFilter] = useState<RecentFilter>("all");

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  // Shown only if something is wrong.
  const status = useQuery({
    queryKey: ["ai-status"],
    queryFn: async () => (await searchApi.status()).data,
    refetchInterval: 60_000,
  });

  const activityQuery = useQuery({
    queryKey: ["user-activity"],
    queryFn: async () => (await userApi.activity()).data,
  });

  const recentQuery = useQuery({
    queryKey: ["content", "recent"],
    queryFn: async () => (await contentApi.listMine({ page: 1, limit: 12 })).data,
    refetchInterval: (query) => {
      const items = query.state.data;
      if (!items) return false;
      return items.some((i) => i.status && UNSETTLED_STATUSES.has(i.status)) ? 4000 : false;
    },
  });

  const recentItems = useMemo(() => recentQuery.data ?? [], [recentQuery.data]);
  const filteredRecent = useMemo(
    () => recentItems.filter((item) => matchesRecentFilter(item, recentFilter)).slice(0, 6),
    [recentItems, recentFilter],
  );

  const stats = statsQuery.data;
  const activities = activityQuery.data ?? [];
  const unsettledCount = recentItems.filter(
    (item) => item.status && UNSETTLED_STATUSES.has(item.status),
  ).length;

  const readyItemForSynthesis = recentItems.find((i) => i.status === "ready");
  const topTag = stats?.tags?.[0];

  const typeSummary = useMemo(() => {
    if (!stats || stats.types.length === 0) return "Nothing saved yet";
    return stats.types
      .slice(0, 3)
      .map((t) => `${t.count} ${t.name.toUpperCase()}`)
      .join(" · ");
  }, [stats]);

  const limit = user?.contentLimit ?? null;
  const total = stats?.totalContents ?? 0;
  const quotaPct = limit ? Math.min(100, Math.round((total / limit) * 100)) : 0;

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = askInput.trim();
    navigate(q ? `/ask?q=${encodeURIComponent(q)}` : "/ask");
  };

  const pinnedPrompt = topTag
    ? `What are the main ideas in my #${topTag.name} notes?`
    : readyItemForSynthesis
      ? `Summarize the key insights from "${readyItemForSynthesis.title}".`
      : null;

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Title & Status Pill */}
      <section aria-labelledby="dashboard-heading" className="flex flex-col gap-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1">
            <h1
              id="dashboard-heading"
              className="font-headline text-[28px] font-semibold leading-[34px] tracking-[-0.4px] text-foreground"
            >
              Dashboard
            </h1>
            <p className="text-sm text-muted-foreground tabular-nums">
              {stats ? `${total.toLocaleString()} item${total === 1 ? "" : "s"} saved` : "Loading"} in{" "}
              {folders.length} folder{folders.length === 1 ? "" : "s"}
              {user?.plan ? ` · ${user.plan.charAt(0).toUpperCase() + user.plan.slice(1)} plan` : ""}
            </p>
          </div>

          {unsettledCount > 0 && (
            <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              Reading {unsettledCount} new item{unsettledCount === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {status.data && !status.data.ai && (
          <p role="status" className="rounded-lg border border-destructive/50 p-4 text-sm">
            {status.data.processing
              ? "AI is not set up, so there are no answers or summaries. The server needs GOOGLE_API_KEY."
              : "The part that reads new items and answers questions isn't running. What you saved is safe, and new items will wait."}
          </p>
        )}

        {/* Unified Quick Ask & Capture Strip */}
        <div className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface-low p-4 lg:flex-row lg:items-center">
          <form onSubmit={handleAskSubmit} role="search" className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary-container text-primary-on-container">
              <Sparkles className="h-4 w-4" />
            </span>
            <input
              type="text"
              value={askInput}
              onChange={(e) => setAskInput(e.target.value)}
              aria-label="Ask My Brain a question"
              placeholder="Ask My Brain anything across your notes, PDFs, and web clips..."
              className="w-full border-0 bg-transparent px-1 py-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-surface-high px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary"
            >
              Ask
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
            <button
              type="button"
              onClick={() => openAddContent("file")}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-high"
            >
              <Upload className="h-3.5 w-3.5 text-primary" />
              Upload PDF
            </button>
            <button
              type="button"
              onClick={() => openAddContent("url")}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-high"
            >
              <Link2 className="h-3.5 w-3.5 text-secondary-accent" />
              Clip URL
            </button>
            <button
              type="button"
              onClick={() => openAddContent("note")}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-high"
            >
              <Edit className="h-3.5 w-3.5 text-tertiary" />
              New Note
            </button>
          </div>
        </div>
      </section>

      {/* Unified Architectural Telemetry Strip */}
      <section aria-labelledby="usage-heading">
        <h2 id="usage-heading" className="sr-only">Usage statistics</h2>
        <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
          <div className="flex flex-col justify-between gap-1.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Saved items</span>
              {stats && (
                <span className="text-xs font-medium tabular-nums text-success">
                  {stats.favorites} ★
                </span>
              )}
            </div>
            {statsQuery.isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <p className="font-headline text-[28px] font-semibold leading-[34px] tabular-nums text-foreground">
                {total.toLocaleString()}
              </p>
            )}
            <p className="truncate text-xs tabular-nums text-muted-foreground">{typeSummary}</p>
          </div>

          <div className="flex flex-col justify-between gap-1.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Plan Capacity</span>
              <span className="text-xs font-medium tabular-nums text-primary">
                {limit ? `${quotaPct}%` : "Unlimited"}
              </span>
            </div>
            {statsQuery.isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="font-headline text-[28px] font-semibold leading-[34px] tabular-nums text-foreground">
                {total.toLocaleString()}
                {limit && (
                  <span className="ml-1 font-body text-sm font-normal text-muted-foreground">
                    / {limit}
                  </span>
                )}
              </p>
            )}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-highest">
              <div
                className="h-full rounded-full bg-primary-container transition-all duration-300"
                style={{ width: limit ? `${quotaPct}%` : "100%" }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-1.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">File Storage</span>
              <span className="text-xs font-medium text-muted-foreground">Originals</span>
            </div>
            {statsQuery.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <p className="font-headline text-[28px] font-semibold leading-[34px] tabular-nums text-foreground">
                {formatBytes(stats?.storageBytes)}
              </p>
            )}
            <p className="text-xs text-muted-foreground">Stored files (50 MB max/item)</p>
          </div>

          <div className="flex flex-col justify-between gap-1.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Shared &amp; Public</span>
              <span className="text-xs font-medium tabular-nums text-secondary-accent">
                {stats?.tags?.length ?? 0} tags
              </span>
            </div>
            {statsQuery.isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <p className="font-headline text-[28px] font-semibold leading-[34px] tabular-nums text-foreground">
                {(stats?.shared ?? 0) + (stats?.public ?? 0)}
              </p>
            )}
            <p className="text-xs tabular-nums text-muted-foreground">
              {stats?.shared ?? 0} shared · {stats?.public ?? 0} public
            </p>
          </div>
        </div>
      </section>

      {/* Primary Workspace Grid: Recently Added (8 cols) + Folders & Synthesis (4 cols) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <section aria-labelledby="recent-heading" className="flex flex-col gap-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="recent-heading"
              className="font-headline text-[22px] font-semibold leading-[28px] tracking-[-0.25px] text-foreground"
            >
              Recently added
            </h2>
            <div className="flex items-center gap-1" role="tablist" aria-label="Filter recent sources">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "pdf", label: "PDFs" },
                  { id: "web", label: "Web Clips" },
                  { id: "note", label: "Notes" },
                ] as Array<{ id: RecentFilter; label: string }>
              ).map((tab) => {
                const active = recentFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRecentFilter(tab.id)}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "bg-surface-high text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {recentQuery.isLoading ? (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4">
                  <Skeleton className="h-12 w-full" />
                </div>
              ))}
            </div>
          ) : recentQuery.isError ? (
            <EmptyState
              icon={Activity}
              title="Could not load recent content"
              description={
                recentQuery.error instanceof Error
                  ? recentQuery.error.message
                  : "Check that the Express backend is running."
              }
              action={
                <Button variant="outline" onClick={() => recentQuery.refetch()}>
                  Try again
                </Button>
              }
            />
          ) : filteredRecent.length === 0 ? (
            <EmptyState
              icon={FileCode2}
              title={recentItems.length === 0 ? "No sources yet" : "No items match this filter"}
              description={
                recentItems.length === 0
                  ? "Upload a PDF, import a URL, or write a Markdown note to begin."
                  : "Switch filter tabs or view your full Content Library."
              }
              action={
                recentItems.length === 0 ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="hero" onClick={() => openAddContent("file")}>
                      <Upload className="h-4 w-4" /> Upload Source
                    </Button>
                    <Button variant="outline" onClick={() => openAddContent("url")}>
                      <Link2 className="h-4 w-4" /> Clip URL
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" onClick={() => setRecentFilter("all")}>
                    Show all
                  </Button>
                )
              }
            />
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low">
              {filteredRecent.map((item, idx) => {
                const kind = getContentKindInfo(item.contentType, item.fileType);
                const folder = item.folder ? folderMap.get(item.folder) : null;
                const featured = idx === 0 && Boolean(item.description);

                return (
                  <article
                    key={item._id}
                    onClick={() => actions.openDetail(item)}
                    className="flex cursor-pointer flex-col gap-2 p-4 transition-colors hover:bg-surface-container"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-surface-high">
                          <ContentTypeIcon contentType={item.contentType} fileType={item.fileType} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-[15px] font-semibold leading-[22px] text-foreground">
                              {item.title}
                            </h3>
                            {item.isOwner && item.status && item.status !== "ready" && (
                              <StatusBadge status={item.status} error={item.error} />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                            {folder ? `${folder.name} · ` : ""}
                            {item.size ? `${formatBytes(item.size)} · ` : ""}
                            {formatRelativeTime(item.createdAt)}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-sm bg-surface-high px-2 py-0.5 text-[11px] font-medium uppercase text-foreground/85">
                          {kind.label}
                        </span>
                        <button
                          type="button"
                          aria-label={`Query ${item.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/ask?q=${encodeURIComponent(`Summarize "${item.title}"`)}`);
                          }}
                          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-surface-high hover:text-primary"
                        >
                          <Sparkles className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {featured && (
                      <p className="max-w-prose pl-12 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </article>
                );
              })}

              <div className="flex items-center justify-between px-4 py-2.5 text-xs text-muted-foreground">
                <span>Showing {filteredRecent.length} latest items</span>
                <button
                  type="button"
                  onClick={() => navigate("/library")}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Open Content Library <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Recent Activity Feed */}
          <div className="mt-2 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-semibold leading-6 text-foreground">
                Recent activity
              </h2>
              <button
                type="button"
                onClick={() => navigate("/settings?tab=activity")}
                className="text-xs font-medium text-primary hover:underline"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low">
              {activityQuery.isLoading ? (
                <div className="p-4">
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : activities.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  Uploads, edits, favorites, and shares will appear here.
                </p>
              ) : (
                activities.slice(0, 5).map((entry) => {
                  const meta = ACTIVITY_META[entry.action] || ACTIVITY_META.edit_content;
                  const Icon = meta.icon;
                  return (
                    <div key={entry._id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <p className="truncate text-xs text-foreground">
                          <span className="font-medium">{meta.label}</span>{" "}
                          <span className="text-muted-foreground">{entry.title || "an item"}</span>
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {formatRelativeTime(entry.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Right 4 Columns: Folders & Pinned Synthesis */}
        <aside aria-label="Folders and quick query" className="flex flex-col gap-6 lg:col-span-4">
          <section aria-labelledby="folders-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="folders-heading"
                className="font-headline text-[22px] font-semibold leading-[28px] tracking-[-0.25px] text-foreground"
              >
                Folders
              </h2>
              <button
                type="button"
                onClick={openCreateFolder}
                className="text-xs font-medium text-primary hover:underline"
              >
                Manage
              </button>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low">
              {folders.length === 0 ? (
                <button
                  type="button"
                  onClick={openCreateFolder}
                  className="flex w-full items-center justify-center gap-2 px-4 py-7 text-xs text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
                >
                  <Plus className="h-4 w-4" />
                  Create your first folder
                </button>
              ) : (
                folders.map((folder, idx) => (
                  <button
                    key={folder._id}
                    type="button"
                    onClick={() => navigate(`/library?folder=${folder._id}`)}
                    className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-surface-container"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "h-2.5 w-2.5 shrink-0 rounded-full",
                          FOLDER_DOT_COLORS[idx % FOLDER_DOT_COLORS.length],
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[15px] font-semibold leading-[22px] text-foreground">
                        {folder.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
                      <span className="text-xs font-medium tabular-nums">{folder.itemCount}</span>
                      <ChevronRight className="h-4 w-4" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          {/* Stitch Pinned Synthesis Action Card (truthfully grounded in user's data) */}
          <article className="flex flex-col gap-4 rounded-lg border border-border bg-surface-container p-4">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="text-[15px] font-semibold leading-[22px] text-foreground">
                  Ask about your notes
                </h3>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {topTag && `#${topTag.name}`}
              </span>
            </header>

            <p className="text-sm leading-relaxed text-muted-foreground">
              {pinnedPrompt ||
                "Save your first link, file or note, and you can ask questions about it."}
            </p>

            <footer className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <span className="text-xs tabular-nums text-muted-foreground">
                {topTag ? `${topTag.count} tagged item${topTag.count === 1 ? "" : "s"}` : `${total} saved`}
              </span>
              {pinnedPrompt ? (
                <button
                  type="button"
                  onClick={() => navigate(`/ask?q=${encodeURIComponent(pinnedPrompt)}`)}
                  className="inline-flex items-center gap-1 rounded bg-primary-container px-3 py-1.5 text-xs font-medium text-primary-on-container transition-opacity hover:opacity-90"
                >
                  Ask
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAddContent("file")}
                  className="inline-flex items-center gap-1 rounded bg-primary-container px-3 py-1.5 text-xs font-medium text-primary-on-container transition-opacity hover:opacity-90"
                >
                  Upload
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </footer>
          </article>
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
        description="This permanently removes the item."
        confirmLabel="Delete"
        destructive
        loading={actions.deleteBusy}
        onConfirm={actions.confirmDelete}
      />
    </div>
  );
};

export default Dashboard;
