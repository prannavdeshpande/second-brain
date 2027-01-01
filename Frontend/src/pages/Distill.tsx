import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bold, Eraser, Highlighter, Loader2, Pencil, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageState } from "@/components/common/PageState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedWarning } from "@/hooks/useUnsavedWarning";
import { contentApi, notesApi } from "@/lib/api";
import { addMark, clearMarks, segmentsOf } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { UNSETTLED_STATUSES, type Mark, type NoteLayers } from "@/types/api";

type Layer = "text" | "bold" | "highlight";
const LAYERS: Array<{ id: Layer; label: string }> = [
  { id: "text", label: "Full text" },
  { id: "bold", label: "Bold only" },
  { id: "highlight", label: "Highlights only" },
];

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

/** Where a point in the page falls in the note's text. */
function offsetAt(root: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

const Distill: React.FC = () => {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const textRef = useRef<HTMLDivElement>(null);
  const [layer, setLayer] = useState<Layer>("text");
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<"marks" | "summary" | "suggest" | "text" | null>(null);

  const item = useQuery({
    queryKey: ["content", "one", id],
    queryFn: async () => (await contentApi.get(id)).data,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && UNSETTLED_STATUSES.has(status) ? 3000 : false;
    },
  });
  const status = item.data?.status;
  const note = useQuery({
    queryKey: ["note", id],
    queryFn: async () => (await notesApi.get(id)).data,
    enabled: Boolean(item.data?.isOwner),
  });
  // A note that was still being processed has text once it is ready.
  const { refetch, isError } = note;
  useEffect(() => {
    if (status === "ready" && isError) void refetch();
    // Only when the status changes: a lasting error must not cause a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const data = note.data;
  const segments = useMemo(() => (data ? segmentsOf(data.text, data.marks) : []), [data]);
  const summaryValue = summary ?? data?.summary ?? "";
  const unsaved = (summary !== null && summary !== data?.summary) || (draft !== null && draft !== data?.text);
  useUnsavedWarning(unsaved);

  useEffect(() => {
    const onChange = () => {
      const root = textRef.current;
      const current = window.getSelection();
      if (!root || !current || current.rangeCount === 0 || current.isCollapsed) return setSelection(null);
      const range = current.getRangeAt(0);
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return setSelection(null);
      setSelection([
        offsetAt(root, range.startContainer, range.startOffset),
        offsetAt(root, range.endContainer, range.endOffset),
      ]);
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);

  const store = (layers: NoteLayers, text?: string) =>
    queryClient.setQueryData(["note", id], (old: typeof data) =>
      old && { ...old, ...layers, ...(text !== undefined && { text }) });

  const failed = (error: unknown) => {
    toast.error(message(error));
  };

  const saveMarks = async (marks: Mark[]) => {
    if (!data || busy) return;
    setBusy("marks");
    try {
      store((await notesApi.save(id, { revision: data.revision, marks })).data);
      window.getSelection()?.removeAllRanges();
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };

  const saveSummary = async () => {
    if (!data || busy) return;
    setBusy("summary");
    try {
      const saved = (await notesApi.save(id, { revision: data.revision, summary: summaryValue })).data;
      store(saved);
      setSummary(null);
      void queryClient.invalidateQueries({ queryKey: ["review"] });
      toast.success("Summary saved");
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };

  const suggest = async () => {
    setBusy("suggest");
    try {
      setSummary((await notesApi.suggestSummary(id)).data.summary);
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };

  const saveText = async () => {
    if (!data || draft === null || busy) return;
    setBusy("text");
    try {
      const { marksLost, ...saved } = (await notesApi.saveText(id, { revision: data.revision, text: draft })).data;
      store(saved, draft);
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      toast.success("Note saved", {
        description: marksLost ? `${marksLost} mark${marksLost === 1 ? " was" : "s were"} on words that are gone.` : undefined,
      });
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };

  if (item.isError) return <PageState error={item.error} onRetry={() => void item.refetch()} />;
  if (!item.data) return <PageState />;
  if (!item.data.isOwner) return <PageState error={new Error("Only the owner of an item can distill it.")} />;

  const waiting = Boolean(status && UNSETTLED_STATUSES.has(status));
  const picked = (level: Mark["level"]) => data?.marks.filter((m) => m.level === level) ?? [];
  const marksIn = { bold: picked("bold"), highlight: picked("highlight") };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24">
      <header className="space-y-2">
        <Link to="/library" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Library
        </Link>
        <h1 className="break-words text-3xl font-semibold">{item.data.title}</h1>
        <p className="max-w-prose text-muted-foreground">
          Bold what matters, highlight the best of that, then write a short summary in your own words.
        </p>
      </header>

      {waiting && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> This item is still being processed. It will be searchable soon.
        </p>
      )}

      {note.isError ? (
        <PageState error={note.error} onRetry={() => void note.refetch()} />
      ) : !data ? (
        <PageState />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-label="Text" className="surface-card min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
              <div role="group" aria-label="What to show" className="flex flex-wrap gap-1">
                {LAYERS.map(({ id: key, label }) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={layer === key ? "secondary" : "ghost"}
                    aria-pressed={layer === key}
                    disabled={draft !== null}
                    onClick={() => setLayer(key)}
                  >
                    {label}
                    {key !== "text" && ` (${marksIn[key].length})`}
                  </Button>
                ))}
              </div>
              {data.editable && draft === null && layer === "text" && (
                <Button size="sm" variant="outline" disabled={waiting} onClick={() => setDraft(data.text)}>
                  <Pencil className="h-4 w-4" /> Edit text
                </Button>
              )}
            </div>

            {draft !== null ? (
              <div className="space-y-3 p-4">
                <Textarea
                  aria-label="Note text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="min-h-[55vh] text-base leading-relaxed"
                />
                <div className="flex gap-2">
                  <Button onClick={() => void saveText()} disabled={busy !== null || !draft.trim() || draft === data.text}>
                    {busy === "text" && <Loader2 className="h-4 w-4 animate-spin" />} Save text
                  </Button>
                  <Button variant="outline" onClick={() => setDraft(null)} disabled={busy !== null}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : layer === "text" ? (
              <div
                ref={textRef}
                className="max-w-prose select-text whitespace-pre-wrap break-words p-5 text-base leading-relaxed"
              >
                {segments.map((s) => {
                  const className = cn(s.bold && "font-semibold", s.highlight && "bg-highlight text-highlight-foreground");
                  return s.highlight ? (
                    <mark key={s.start} className={className}>{s.text}</mark>
                  ) : (
                    <span key={s.start} className={className}>{s.text}</span>
                  );
                })}
              </div>
            ) : marksIn[layer].length ? (
              <ul className="space-y-3 p-5">
                {marksIn[layer].map((m) => (
                  <li key={m.start} className="whitespace-pre-wrap break-words border-b border-border pb-3 text-base leading-relaxed last:border-0">
                    {m.quote}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-5 text-muted-foreground">
                Nothing here yet. Open the full text, select some words, then choose {layer === "bold" ? "Bold" : "Highlight"}.
              </p>
            )}
            {data.truncated && (
              <p className="border-t border-border p-4 text-sm text-muted-foreground">This is only the first part of a very long text.</p>
            )}
          </section>

          <aside className="surface-card space-y-3 p-4 lg:sticky lg:top-6">
            <h2 className="text-lg font-semibold">Your summary</h2>
            <Textarea
              aria-label="Your summary"
              rows={8}
              maxLength={10000}
              value={summaryValue}
              placeholder="If you had one minute to explain this, what would you say?"
              onChange={(e) => setSummary(e.target.value)}
              className="text-base"
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void saveSummary()} disabled={busy !== null || summary === null || summary === data.summary}>
                {busy === "summary" && <Loader2 className="h-4 w-4 animate-spin" />} Save summary
              </Button>
              {!summaryValue.trim() && (
                <Button variant="outline" onClick={() => void suggest()} disabled={busy !== null || waiting}>
                  {busy === "suggest" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Suggest one
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Suggestions are written by AI from this item. Nothing is saved until you save it.
            </p>
            <Button variant="link" className="h-auto p-0" asChild>
              <Link to={`/ask?about=${id}`}>Ask a question about this item</Link>
            </Button>
          </aside>
        </div>
      )}

      {data && layer === "text" && draft === null && selection && (
        <div
          role="toolbar"
          aria-label="Mark the selected words"
          className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 gap-1 rounded border border-border-strong bg-popover p-1.5 shadow-overlay"
          // Keeps the words selected while a button is pressed.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
        >
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void saveMarks(addMark(data.text, data.marks, "bold", ...selection))}>
            <Bold className="h-4 w-4" /> Bold
          </Button>
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void saveMarks(addMark(data.text, data.marks, "highlight", ...selection))}>
            <Highlighter className="h-4 w-4" /> Highlight
          </Button>
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void saveMarks(clearMarks(data.text, data.marks, ...selection))}>
            <Eraser className="h-4 w-4" /> Clear
          </Button>
        </div>
      )}
    </div>
  );
};

export default Distill;
