import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUp,
  BookmarkPlus,
  Copy,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  History,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AiText } from "@/components/AiText";
import { LanguageSelect } from "@/components/LanguageSelect";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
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
  durationMs: number;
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
  return (
    <AiText
      className="max-w-prose text-[15px] leading-6"
      citation={(num) => validIndices.has(num) ? (
        <button
          type="button"
          onClick={() => onSelectCitation(num)}
          title={`Highlight citation [${num}]`}
          className={cn(
            "mx-0.5 inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-medium transition-colors",
            activeSourceIndex === num
              ? "bg-primary-container text-primary-on-container"
              : "bg-surface-high text-primary hover:opacity-80",
          )}
        >
          [{num}]
        </button>
      ) : null}
    >
      {text}
    </AiText>
  );
}

const AskBrain: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { folders, openAddContent } = useWorkspace();
  const actions = useContentActions();

  const { user } = useAuth();
  // For this visit only; the lasting choice is in Settings.
  const [chosen, setChosen] = useState<string | null>(null);
  const language = chosen ?? user?.language ?? "";
  const [queryInput, setQueryInput] = useState("");
  const [history, setHistory] = useState<ConversationTurn[]>(loadSessionHistory);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(() => {
    const saved = loadSessionHistory();
    return saved.length > 0 ? saved[saved.length - 1].id : null;
  });
  const [highlightedCite, setHighlightedCite] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);

  const citationRefs = useRef<Map<number, HTMLElement>>(new Map());
  const autoAskedRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const folderMap = useMemo(
    () => new Map<string, Folder>(folders.map((f) => [f._id, f])),
    [folders],
  );

  const about = searchParams.get("about");
  const aboutQuery = useQuery({
    queryKey: ["content", "one", about],
    queryFn: async () => (await contentApi.get(about!)).data,
    enabled: Boolean(about),
  });

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const readyCheckQuery = useQuery({
    queryKey: ["content", "ask-check"],
    queryFn: async () => (await contentApi.listMine({ page: 1, limit: 20 })).data,
  });

  const totalContents = statsQuery.data?.totalContents ?? 0;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(history.slice(-20)));
    } catch {
      // Ignore
    }
  }, [history]);

  const activeTurn = useMemo(
    () => history.find((t) => t.id === activeTurnId) ?? history[history.length - 1] ?? null,
    [history, activeTurnId],
  );

  const suggestedPrompts = useMemo(() => {
    if (about) return ["Summarize this in five points.", "What should I remember from this?", "What questions does this leave open?"];
    const tags = (statsQuery.data?.tags ?? []).slice(0, 2).map((t) => t.name);
    const ready = (readyCheckQuery.data ?? []).filter((i) => i.status === "ready");
    const list: string[] = [];
    if (ready[0]) list.push(`Summarize key findings from "${ready[0].title}".`);
    if (tags[0]) list.push(`Compare what my saved sources say about ${tags[0]}.`);
    if (tags[1]) list.push(`What key concepts appear across my ${tags[1]} notes?`);
    if (list.length < 3) list.push("What are the most important takeaways across my library?");
    return list.slice(0, 3);
  }, [about, statsQuery.data?.tags, readyCheckQuery.data]);

  const runQuery = async (raw: string) => {
    const q = raw.trim();
    if (!q || asking) return;
    setAsking(true);
    setError(null);
    setHighlightedCite(null);
    const started = performance.now();
    try {
      const res = await searchApi.ask(q, { contentId: about ?? undefined, language });
      const durationMs = Math.max(100, Math.round(performance.now() - started));
      const turn: ConversationTurn = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        query: q,
        answer: res.data.answer,
        sources: res.data.sources || [],
        durationMs,
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [...prev, turn]);
      setActiveTurnId(turn.id);
      setQueryInput("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "AI search failed. Verify the backend and ML service are running.",
      );
    } finally {
      setAsking(false);
    }
  };

  useEffect(() => {
    const q = searchParams.get("q");
    if (q && q.trim() && autoAskedRef.current !== q) {
      autoAskedRef.current = q;
      setQueryInput(q);
      void runQuery(q);
      setSearchParams(about ? { about } : {}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleCiteClick = (num: number) => {
    setHighlightedCite(num);
    citationRefs.current.get(num)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Synthesis copied");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  // Truthfully saves the AI synthesis as a real indexed Markdown (.md) note via POST /api/content
  const handleSaveAsNote = async (turn: ConversationTurn) => {
    setSavingNoteId(turn.id);
    try {
      const sourcesMd = turn.sources
        .map((s) => `- [${s.index}] ${s.title || s.source}${s.page ? ` (p. ${s.page})` : ""}`)
        .join("\n");
      const content = `# ${turn.query}\n\n${turn.answer}\n${sourcesMd ? `\n## Sources\n${sourcesMd}\n` : ""}`;
      const slug =
        turn.query
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 50) || "synthesis";
      const file = new File([content], `${slug}.md`, { type: "text/markdown" });
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", `Synthesis: ${turn.query.slice(0, 120)}`);
      formData.append("description", turn.answer.slice(0, 180));
      formData.append("tags", "synthesis,ai-answer");
      await contentApi.uploadFile(formData);
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      void queryClient.invalidateQueries({ queryKey: ["user-stats"] });
      toast.success("Saved as a Markdown note in your library");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save note.");
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleOpenSource = async (src: SearchSource) => {
    if (!src.contentId) {
      const ext = safeHttpUrl(src.source);
      if (ext) window.open(ext, "_blank", "noopener,noreferrer");
      return;
    }
    setLoadingSourceId(src.contentId);
    try {
      const res = await contentApi.get(src.contentId);
      actions.openDetail(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load referenced source.");
    } finally {
      setLoadingSourceId(null);
    }
  };

  const handleNewThread = () => {
    setHistory([]);
    setActiveTurnId(null);
    setHighlightedCite(null);
    setError(null);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
    inputRef.current?.focus();
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Page Heading & Thread Controls */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[32px] font-bold leading-[38px] tracking-[-0.5px] text-foreground lg:text-[44px] lg:leading-[50px] lg:tracking-[-0.75px]">
            Ask My Brain
          </h1>
          <p className="text-sm text-muted-foreground">
            Grounded answers across {totalContents.toLocaleString()} indexed source{totalContents === 1 ? "" : "s"} · Semantic retrieval with inline citations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-low px-3 py-1.5 text-xs font-medium text-muted-foreground whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
            Context: {totalContents.toLocaleString()} sources
          </span>
          <button
            type="button"
            onClick={handleNewThread}
            className="inline-flex items-center gap-1 rounded border border-border bg-surface-low px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-high whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            New Thread
          </button>
        </div>
      </section>

      {/* Suggested Prompts Strip */}
      {suggestedPrompts.length > 0 && (
        <section aria-label="Suggested questions" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Suggested:</span>
          {suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                setQueryInput(prompt);
                inputRef.current?.focus();
              }}
              className="rounded-full border border-border bg-surface-low px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              {prompt.length > 48 ? `${prompt.slice(0, 46)}…` : prompt}
            </button>
          ))}
        </section>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Unable to generate answer</p>
            <p className="text-xs opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* 12-Col Conversational Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Thread & Composer */}
        <section aria-label="AI conversation" className="flex flex-col gap-4 lg:col-span-8">
          <div className="flex flex-col gap-4">
            {asking && (
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-low p-6">
                <div className="flex items-center gap-2 text-sm font-medium text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Retrieving sources and synthesizing answer...
                </div>
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            )}

            {!asking && activeTurn && (
              <>
                {/* User Message */}
                <div className="flex justify-end">
                  <div className="max-w-2xl rounded-lg border border-border bg-surface-high p-4">
                    <p className="text-[15px] leading-6 text-foreground">{activeTurn.query}</p>
                  </div>
                </div>

                {/* Synthesis Card */}
                <article className="flex flex-col gap-4 rounded-lg border border-border bg-surface-low p-6">
                  <header className="flex items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded bg-primary-container text-primary-on-container">
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[15px] font-semibold text-foreground">
                        Second Brain Synthesis
                      </span>
                    </div>
                    <span className="text-xs font-medium tabular-nums text-secondary-accent">
                      {activeTurn.sources.length} source{activeTurn.sources.length === 1 ? "" : "s"} cited ·{" "}
                      {(activeTurn.durationMs / 1000).toFixed(1)}s
                    </span>
                  </header>

                  <div className="flex flex-col gap-3">
                    {renderAnswerWithCitations(
                      activeTurn.answer,
                      activeTurn.sources,
                      highlightedCite,
                      handleCiteClick,
                    )}
                  </div>

                  <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(activeTurn.answer)}
                        className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        disabled={savingNoteId === activeTurn.id}
                        onClick={() => handleSaveAsNote(activeTurn)}
                        className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                      >
                        {savingNoteId === activeTurn.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BookmarkPlus className="h-3.5 w-3.5" />
                        )}
                        Save as Note
                      </button>
                    </div>
                    <span className="text-xs text-muted-foreground">Vector RAG</span>
                  </footer>
                </article>
              </>
            )}

            {!asking && !activeTurn && totalContents === 0 && (
              <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface-low px-6 py-12 text-center">
                <Sparkles className="mb-3 h-7 w-7 text-primary" />
                <h2 className="font-headline text-xl font-semibold text-foreground">
                  Add sources to start asking
                </h2>
                <p className="mt-1 mb-5 max-w-md text-sm text-muted-foreground">
                  Once uploaded files or URLs finish indexing, answers appear here with exact source citations.
                </p>
                <Button variant="hero" onClick={() => openAddContent("file")}>
                  <Plus className="h-4 w-4" /> Upload Source
                </Button>
              </div>
            )}
          </div>

          {about && (
            <div className="flex items-center justify-between gap-3 rounded border border-primary/50 bg-surface-low px-4 py-2 text-sm">
              <span className="min-w-0 truncate">
                Asking only about <strong>{aboutQuery.data?.title ?? "one item"}</strong>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setSearchParams({}, { replace: true })}>
                Ask everything
              </Button>
            </div>
          )}

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runQuery(queryInput);
            }}
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface-low p-4 transition-colors focus-within:border-primary"
          >
            <label htmlFor="ask-prompt-input" className="sr-only">
              Ask a question across your Second Brain
            </label>
            <textarea
              ref={inputRef}
              id="ask-prompt-input"
              rows={2}
              maxLength={2000}
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void runQuery(queryInput);
                }
              }}
              placeholder="Ask a follow-up question across your notes, PDFs, and web clips..."
              className="w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="ask-language" className="sr-only">Answer language</label>
                <LanguageSelect
                  id="ask-language"
                  className="w-48"
                  value={language}
                  automatic="Same as my question"
                  onChange={setChosen}
                />
                <span className="inline-flex items-center gap-1 rounded bg-surface-high px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  <FolderIcon className="h-3.5 w-3.5 text-primary" />
                  All Sources
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-surface-high px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-secondary-accent" />
                  Semantic RAG
                </span>
              </div>
              <Button
                type="submit"
                variant="hero"
                size="sm"
                className="h-9 px-4"
                disabled={asking || !queryInput.trim()}
              >
                {asking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Send
                    <ArrowUp className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>

        {/* Right 4 Columns: Citations & Session History */}
        <aside aria-label="Referenced sources" className="flex flex-col gap-6 lg:col-span-4">
          {/* Citations */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-[22px] font-semibold leading-[28px] tracking-[-0.25px] text-foreground">
                Citations
              </h2>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {activeTurn ? `${activeTurn.sources.length} matched` : "0 matched"}
              </span>
            </div>

            {!activeTurn || activeTurn.sources.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-surface-low px-4 py-8 text-center text-xs text-muted-foreground">
                Referenced documents and snippets appear here when you run a query.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {activeTurn.sources.map((src) => {
                  const active = highlightedCite === src.index;
                  const extUrl = safeHttpUrl(src.source);
                  return (
                    <article
                      key={`${src.index}-${src.contentId || src.source}`}
                      ref={(el) => {
                        if (el) citationRefs.current.set(src.index, el);
                        else citationRefs.current.delete(src.index);
                      }}
                      className={cn(
                        "flex flex-col gap-2 rounded-lg border bg-surface-low p-4 transition-colors",
                        active ? "border-primary" : "border-border",
                      )}
                    >
                      <header className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "rounded-sm px-1.5 py-0.5 text-[11px] font-medium",
                              active
                                ? "bg-primary-container text-primary-on-container"
                                : "bg-surface-high text-primary",
                            )}
                          >
                            [{src.index}]
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {src.page ? `p. ${src.page}` : src.contentType || "source"}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium tabular-nums text-secondary-accent">
                          {(src.score * 100).toFixed(1)}%
                        </span>
                      </header>

                      <h3 className="text-[14px] font-semibold leading-5 text-foreground">
                        {src.title || src.source}
                      </h3>

                      <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                        &ldquo;{src.snippet}&rdquo;
                      </p>

                      <div className="flex items-center justify-end gap-1 pt-1">
                        {extUrl && (
                          <button
                            type="button"
                            aria-label="Open external URL"
                            onClick={() => window.open(extUrl, "_blank", "noopener,noreferrer")}
                            className="rounded p-1 text-muted-foreground hover:bg-surface-high hover:text-foreground"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {src.contentId && (
                          <button
                            type="button"
                            disabled={loadingSourceId === src.contentId}
                            onClick={() => handleOpenSource(src)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-primary hover:bg-surface-high"
                          >
                            {loadingSourceId === src.contentId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <FileText className="h-3 w-3" />
                            )}
                            Inspect
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Session History */}
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-low p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <History className="h-3.5 w-3.5 text-muted-foreground" />
                Session history
              </h3>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleNewThread}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Questions in this tab are kept locally for the session.
              </p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {[...history].reverse().map((turn) => (
                  <button
                    key={turn.id}
                    type="button"
                    onClick={() => {
                      setActiveTurnId(turn.id);
                      setHighlightedCite(null);
                    }}
                    className={cn(
                      "w-full rounded px-2.5 py-2 text-left text-xs transition-colors",
                      activeTurn?.id === turn.id
                        ? "bg-surface-high text-foreground"
                        : "text-muted-foreground hover:bg-surface-container hover:text-foreground",
                    )}
                  >
                    <p className="line-clamp-1 font-medium">{turn.query}</p>
                    <p className="mt-0.5 text-[10px] opacity-75">
                      {turn.sources.length} source{turn.sources.length === 1 ? "" : "s"}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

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

export default AskBrain;
