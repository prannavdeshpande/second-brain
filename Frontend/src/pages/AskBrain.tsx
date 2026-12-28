import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  BookOpen,
  Copy,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { useWorkspace } from "@/components/layout/AppLayout";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, searchApi, userApi } from "@/lib/api";
import { safeHttpUrl } from "@/lib/format";
import type { Folder, SearchSource } from "@/types/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface ConversationTurn {
  id: string;
  query: string;
  answer: string;
  sources: SearchSource[];
  timestamp: string;
}

const SESSION_KEY = "sb_ask_history";

function loadSessionHistory(): ConversationTurn[] {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-20) : [];
  } catch {
    return [];
  }
}

function renderAnswerWithCitations(
  text: string,
  sources: SearchSource[],
  activeSourceIndex: number | null,
  onSelectCitation: (idx: number) => void,
) {
  const validIndices = new Set(sources.map((s) => s.index));
  const paragraphs = text.split(/\n{2,}/);

  return paragraphs.map((paragraph, pIdx) => {
    const parts = paragraph.split(/(\[\d+\])/g);
    return (
      <p key={pIdx} className="leading-relaxed text-foreground/95">
        {parts.map((part, i) => {
          const match = /^\[(\d+)\]$/.exec(part);
          if (match) {
            const num = Number(match[1]);
            if (validIndices.has(num)) {
              const isActive = activeSourceIndex === num;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectCitation(num)}
                  title={`Jump to source [${num}]`}
                  className={cn(
                    "mx-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-md border px-1 align-baseline font-mono text-[11px] font-semibold transition-all",
                    isActive
                      ? "border-primary bg-primary text-primary-foreground shadow-glow"
                      : "border-primary/40 bg-primary/15 text-primary hover:bg-primary/25",
                  )}
                >
                  {num}
                </button>
              );
            }
          }
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

const AskBrain: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { folders, openAddContent } = useWorkspace();
  const actions = useContentActions();

  const [queryInput, setQueryInput] = useState("");
  const [history, setHistory] = useState<ConversationTurn[]>(loadSessionHistory);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(() => {
    const saved = loadSessionHistory();
    return saved.length > 0 ? saved[saved.length - 1].id : null;
  });
  const [highlightedSource, setHighlightedSource] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);

  const sourceRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const autoAskedRef = useRef<string | null>(null);

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const readyCheckQuery = useQuery({
    queryKey: ["content", "ask-check"],
    queryFn: async () => (await contentApi.listMine({ page: 1, limit: 20 })).data,
  });

  const readyCount = useMemo(
    () => (readyCheckQuery.data ?? []).filter((item) => item.status === "ready").length,
    [readyCheckQuery.data],
  );

  // Persist session-only conversation history
  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(history.slice(-20)));
    } catch {
      // Ignore storage errors
    }
  }, [history]);

  const activeTurn = useMemo(
    () => history.find((t) => t.id === activeTurnId) ?? history[history.length - 1] ?? null,
    [history, activeTurnId],
  );

  const suggestedQuestions = useMemo(() => {
    const tags = (statsQuery.data?.tags ?? []).slice(0, 3).map((t) => t.name);
    const items = (readyCheckQuery.data ?? []).filter((i) => i.status === "ready").slice(0, 2);
    const prompts: string[] = [];
    if (items[0]) {
      prompts.push(`Summarize the key ideas from "${items[0].title}"`);
    }
    if (tags[0]) {
      prompts.push(`What do my saved sources say about ${tags[0]}?`);
    }
    if (tags[1]) {
      prompts.push(`Compare the main themes across my ${tags[1]} notes`);
    }
    if (prompts.length < 3) {
      prompts.push("What are the most important takeaways across my library?");
    }
    if (prompts.length < 4) {
      prompts.push("List any action items or recommendations mentioned in my documents");
    }
    return prompts.slice(0, 4);
  }, [statsQuery.data?.tags, readyCheckQuery.data]);

  const runQuery = async (raw: string) => {
    const q = raw.trim();
    if (!q || asking) return;
    setAsking(true);
    setError(null);
    setHighlightedSource(null);
    try {
      const res = await searchApi.ask(q);
      const turn: ConversationTurn = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        query: q,
        answer: res.data.answer,
        sources: res.data.sources || [],
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [...prev, turn]);
      setActiveTurnId(turn.id);
      setQueryInput("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "AI search failed. Please verify the backend and ML service are running.",
      );
    } finally {
      setAsking(false);
    }
  };

  // Support /ask?q=... deep-links from Dashboard / Command Palette / Detail Drawer
  useEffect(() => {
    const q = searchParams.get("q");
    if (q && q.trim() && autoAskedRef.current !== q) {
      autoAskedRef.current = q;
      setQueryInput(q);
      void runQuery(q);
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleCitationClick = (idx: number) => {
    setHighlightedSource(idx);
    const el = sourceRefs.current.get(idx);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleOpenSourceDocument = async (source: SearchSource) => {
    if (!source.contentId) {
      const ext = safeHttpUrl(source.source);
      if (ext) window.open(ext, "_blank", "noopener,noreferrer");
      return;
    }
    setLoadingSourceId(source.contentId);
    try {
      const res = await contentApi.get(source.contentId);
      actions.openDetail(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load referenced document.");
    } finally {
      setLoadingSourceId(null);
    }
  };

  const handleCopyAnswer = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Answer copied to clipboard");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    setActiveTurnId(null);
    setHighlightedSource(null);
    setError(null);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
  };

  const noReadyContent = !readyCheckQuery.isLoading && (statsQuery.data?.totalContents ?? 0) === 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
            <Sparkles className="h-3 w-3" /> Grounded Semantic Search
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Ask My Brain</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Answers are retrieved strictly from your own <span className="font-medium text-foreground">ready</span> indexed content, with inline citations.
          </p>
        </div>

        {history.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleClearHistory}>
            <Trash2 className="h-3.5 w-3.5" /> Clear session
          </Button>
        )}
      </div>

      {/* Main Prompt Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(queryInput);
        }}
        className="surface-card overflow-hidden p-3 focus-within:border-primary/60 focus-within:shadow-glow"
      >
        <Textarea
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void runQuery(queryInput);
            }
          }}
          placeholder="Ask a question across your documents, videos, links, and notes..."
          rows={2}
          maxLength={2000}
          className="resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          <span className="text-[11px] text-muted-foreground">
            Press <kbd className="rounded border border-border bg-secondary px-1 py-0.5 font-mono text-[10px]">Enter</kbd> to ask · <kbd className="rounded border border-border bg-secondary px-1 py-0.5 font-mono text-[10px]">Shift+Enter</kbd> for new line
            {readyCount > 0 && ` · ${readyCount}+ ready source${readyCount === 1 ? "" : "s"}`}
          </span>
          <Button type="submit" variant="hero" size="sm" disabled={asking || !queryInput.trim()}>
            {asking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Searching...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" /> Ask AI
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/35 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">Unable to generate answer</p>
            <p className="text-xs text-destructive/90">{error}</p>
          </div>
        </div>
      )}

      {/* Split layout: Active Answer + Sources | Session History */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Answer Column */}
        <div className="space-y-5 lg:col-span-8">
          <AnimatePresence mode="wait">
            {asking ? (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="surface-card space-y-4 p-6"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Retrieving relevant excerpts and synthesizing answer...
                </div>
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
                <div className="grid gap-3 pt-2 sm:grid-cols-2">
                  <Skeleton className="h-24 rounded-xl" />
                  <Skeleton className="h-24 rounded-xl" />
                </div>
              </motion.div>
            ) : activeTurn ? (
              <motion.div
                key={activeTurn.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-5"
              >
                {/* Answer Card */}
                <div className="surface-card space-y-4 border-primary/25 p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                        Question
                      </p>
                      <h2 className="mt-1 text-base font-semibold text-foreground sm:text-lg">
                        {activeTurn.query}
                      </h2>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Copy answer"
                      onClick={() => handleCopyAnswer(activeTurn.answer)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="space-y-3 border-t border-border/70 pt-4 text-sm">
                    {renderAnswerWithCitations(
                      activeTurn.answer,
                      activeTurn.sources,
                      highlightedSource,
                      handleCitationClick,
                    )}
                  </div>
                </div>

                {/* Source Citations */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <BookOpen className="h-4 w-4 text-primary" />
                      Referenced sources ({activeTurn.sources.length})
                    </h3>
                    {activeTurn.sources.length > 0 && (
                      <span className="text-[11px] text-muted-foreground">
                        Click a citation badge in the answer to highlight
                      </span>
                    )}
                  </div>

                  {activeTurn.sources.length === 0 ? (
                    <div className="surface-card p-6 text-center text-sm text-muted-foreground">
                      No matching excerpts were found in your indexed content for this question.
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {activeTurn.sources.map((src) => {
                        const isHighlighted = highlightedSource === src.index;
                        const extUrl = safeHttpUrl(src.source);
                        return (
                          <div
                            key={`${src.index}-${src.contentId || src.source}`}
                            ref={(el) => {
                              if (el) sourceRefs.current.set(src.index, el);
                              else sourceRefs.current.delete(src.index);
                            }}
                            className={cn(
                              "surface-card flex flex-col gap-2.5 p-4 transition-all",
                              isHighlighted && "border-primary bg-primary/8 shadow-glow",
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold",
                                    isHighlighted
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-primary/35 bg-primary/12 text-primary",
                                  )}
                                >
                                  {src.index}
                                </span>
                                <ContentTypeIcon contentType={src.contentType} className="h-3.5 w-3.5" />
                                <p className="truncate text-sm font-semibold text-foreground">
                                  {src.title || src.source}
                                </p>
                              </div>
                              <Badge variant="secondary" className="shrink-0 font-mono text-[10px] tabular-nums">
                                {Math.round(src.score * 100)}%
                              </Badge>
                            </div>

                            <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                              &ldquo;{src.snippet}&rdquo;
                            </p>

                            <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                              <span className="truncate font-mono">
                                {src.page ? `Page ${src.page}` : src.source}
                              </span>
                              <div className="flex shrink-0 items-center gap-1">
                                {extUrl && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6"
                                    aria-label="Open source URL"
                                    onClick={() => window.open(extUrl, "_blank", "noopener,noreferrer")}
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                  </Button>
                                )}
                                {src.contentId && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-[11px] text-primary"
                                    disabled={loadingSourceId === src.contentId}
                                    onClick={() => handleOpenSourceDocument(src)}
                                  >
                                    {loadingSourceId === src.contentId ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <FileText className="h-3 w-3" />
                                    )}
                                    Inspect
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            ) : noReadyContent ? (
              <motion.div
                key="empty-library"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="surface-card flex flex-col items-center justify-center p-12 text-center"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="mb-1.5 text-lg font-semibold">Add knowledge to unlock AI answers</h2>
                <p className="mb-5 max-w-md text-sm text-muted-foreground">
                  Upload a document, import a URL, or write a Markdown note. Once indexed, Ask My Brain will answer questions with citations.
                </p>
                <Button variant="hero" onClick={() => openAddContent("file")}>
                  <Plus className="h-4 w-4" /> Add your first item
                </Button>
              </motion.div>
            ) : (
              <motion.div
                key="starter"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="surface-card space-y-4 p-6"
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Suggested questions
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {suggestedQuestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void runQuery(prompt)}
                      className="rounded-xl border border-border bg-secondary/40 p-3.5 text-left text-xs leading-relaxed text-foreground/90 transition-all hover:border-primary/45 hover:bg-primary/10"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Rail: Session Conversation History */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="surface-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-primary" />
                Session history
              </h3>
              <Badge variant="outline" className="text-[10px]">
                Browser session only
              </Badge>
            </div>
            {history.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                Questions you ask in this tab appear here. Server-side thread persistence is not yet supported by the API.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                {[...history].reverse().map((turn) => {
                  const isSelected = activeTurn?.id === turn.id;
                  return (
                    <button
                      key={turn.id}
                      type="button"
                      onClick={() => {
                        setActiveTurnId(turn.id);
                        setHighlightedSource(null);
                      }}
                      className={cn(
                        "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                        isSelected
                          ? "border-primary/45 bg-primary/12 text-foreground"
                          : "border-transparent bg-secondary/35 text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
                      )}
                    >
                      <p className="line-clamp-2 text-xs font-medium">{turn.query}</p>
                      <p className="mt-1 text-[10px] opacity-75">
                        {turn.sources.length} source{turn.sources.length === 1 ? "" : "s"} ·{" "}
                        {new Date(turn.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeTurn && suggestedQuestions.length > 0 && (
            <div className="surface-card p-4">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Ask another
              </h3>
              <div className="space-y-1.5">
                {suggestedQuestions.slice(0, 3).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void runQuery(prompt)}
                    className="w-full rounded-lg border border-border/70 bg-secondary/30 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Shared Modals */}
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

export default AskBrain;
