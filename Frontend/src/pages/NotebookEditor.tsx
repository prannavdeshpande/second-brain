import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Download, Link2, Loader2, Plus, Quote, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Markdown } from "@/components/common/Markdown";
import { PageState } from "@/components/common/PageState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedWarning } from "@/hooks/useUnsavedWarning";
import { contentApi, notebooksApi, triggerBrowserDownload } from "@/lib/api";
import type { Notebook, NotebookItem } from "@/types/api";

type Form = Pick<Notebook, "title" | "intro" | "draft" | "items">;

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
const formOf = ({ title, intro, draft, items }: Notebook): Form => ({ title, intro, draft, items });
const bodyOf = ({ items, ...rest }: Form) => ({ ...rest, items: items.map((item) => item._id) });

/** The parts of a note worth starting from, with where they came from. */
function excerpt(item: NotebookItem): string {
  const source = item.contentType === "file" ? item.title : `${item.title} (${item.source})`;
  const parts = [`## ${item.title}`];
  if (item.summary) parts.push(item.summary);
  if (item.highlights.length) parts.push(item.highlights.map((h) => `- ${h.replace(/\s+/g, " ")}`).join("\n"));
  return [...parts, `Source: ${source}`].join("\n\n");
}

const NotebookEditor: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<"delete" | "share" | "unshare">("share");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");

  const saved = useQuery({ queryKey: ["notebook", id], queryFn: async () => (await notebooksApi.get(id)).data });
  const found = useQuery({
    queryKey: ["content", "notebook-picker", term],
    queryFn: async () => (await contentApi.listMine({ q: term, limit: 8 })).data,
  });
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const notebook = saved.data;
  const current = form ?? (notebook ? formOf(notebook) : null);
  const unsaved = Boolean(notebook && form && JSON.stringify(bodyOf(form)) !== JSON.stringify(bodyOf(formOf(notebook))));
  useUnsavedWarning(unsaved);

  if (saved.isError) return <PageState error={saved.error} onRetry={() => void saved.refetch()} />;
  if (!notebook || !current) return <PageState />;

  const change = (changes: Partial<Form>) => setForm({ ...current, ...changes });
  const store = (next: Notebook) => {
    queryClient.setQueryData(["notebook", id], next);
    void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
  };

  const save = async (): Promise<boolean> => {
    if (!unsaved) return true;
    const sent = current;
    setSaving(true);
    try {
      store((await notebooksApi.update(id, bodyOf(sent))).data);
      // Keep anything typed while this was saving.
      setForm((now) => (now === sent ? null : now));
      return true;
    } catch (error) {
      toast.error(message(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const updateLink = async (action: "share" | "updateShare" | "unshare") => {
    setLinkBusy(true);
    try {
      if (action !== "unshare" && !(await save())) return;
      const share = action === "unshare" ? (await notebooksApi.unshare(id), null) : (await notebooksApi[action](id)).data;
      queryClient.setQueryData(["notebook", id], (old: Notebook | undefined) => old && { ...old, share });
      void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      toast.success({ share: "Link created", updateShare: "Readers now see this version", unshare: "The link no longer works" }[action]);
      setConfirmOpen(false);
    } catch (error) {
      toast.error(message(error));
    } finally {
      setLinkBusy(false);
    }
  };

  // The action stays set while the dialog closes, so its text does not change on the way out.
  const ask = (action: typeof confirm) => {
    setConfirm(action);
    setConfirmOpen(true);
  };

  const remove = async () => {
    setLinkBusy(true);
    try {
      await notebooksApi.remove(id);
      void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      navigate("/notebooks", { replace: true });
    } catch (error) {
      toast.error(message(error));
      setLinkBusy(false);
    }
  };

  const move = (index: number, by: number) => {
    const items = [...current.items];
    [items[index], items[index + by]] = [items[index + by], items[index]];
    change({ items });
  };

  const url = notebook.share?.token ? `${window.location.origin}/n/${notebook.share.token}` : null;
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error("Copying isn't allowed here. Select the text and copy it yourself.");
    }
  };
  const download = () => {
    const text = [`# ${current.title}`, current.intro, current.draft].filter((part) => part.trim()).join("\n\n");
    const name = current.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "notebook";
    triggerBrowserDownload(new Blob([`${text}\n`], { type: "text/markdown" }), `${name}.md`);
  };
  const chosen = new Set(current.items.map((item) => item._id));
  const options = (found.data ?? []).filter((item) => !chosen.has(item._id));

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/notebooks" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Notebooks
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground" aria-live="polite">{unsaved ? "Not saved" : "Saved"}</span>
          <Button variant="outline" size="sm" onClick={download}><Download className="h-4 w-4" /> Download</Button>
          <Button size="sm" onClick={() => void save()} disabled={!unsaved || saving || !current.title.trim()}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 space-y-4">
          <Input aria-label="Title" value={current.title} maxLength={200} onChange={(e) => change({ title: e.target.value })} className="h-auto py-2 font-headline text-2xl font-semibold md:text-3xl" />
          <Textarea aria-label="Short introduction" rows={2} maxLength={2000} placeholder="A sentence or two about this (optional)" value={current.intro} onChange={(e) => change({ intro: e.target.value })} className="text-base" />
          <div className="surface-card">
            <div className="flex gap-1 border-b border-border p-2">
              <Button size="sm" variant={preview ? "ghost" : "secondary"} aria-pressed={!preview} onClick={() => setPreview(false)}>Write</Button>
              <Button size="sm" variant={preview ? "secondary" : "ghost"} aria-pressed={preview} onClick={() => setPreview(true)}>Preview</Button>
            </div>
            {preview ? (
              <div className="min-h-[45vh] max-w-prose break-words p-5">
                {current.draft.trim() ? <Markdown text={current.draft} /> : <p className="text-muted-foreground">Nothing written yet.</p>}
              </div>
            ) : (
              <Textarea aria-label="Your draft" placeholder="Write here. Use “Add to draft” on a note to start from its summary and highlights." value={current.draft} maxLength={200000} onChange={(e) => change({ draft: e.target.value })} className="min-h-[45vh] border-0 bg-transparent p-5 text-base leading-relaxed" />
            )}
          </div>
        </section>

        <aside className="min-w-0 space-y-6">
          <section className="surface-card space-y-3 p-4">
            <h2 className="text-lg font-semibold">Notes in this notebook</h2>
            {current.items.length === 0 && <p className="text-sm text-muted-foreground">Add notes from your library below.</p>}
            <ul className="space-y-2">
              {current.items.map((item, index) => (
                <li key={item._id} className="space-y-1 border-b border-border pb-2 last:border-0">
                  <Link to={`/library/${item._id}`} className="block truncate font-semibold hover:text-primary">{item.title}</Link>
                  <div className="flex items-center">
                    <Button size="sm" variant="ghost" className="mr-auto px-1" onClick={() => { setPreview(false); change({ draft: `${current.draft.trimEnd()}${current.draft.trim() ? "\n\n" : ""}${excerpt(item)}\n` }); }}>
                      <Quote className="h-4 w-4" /> Add to draft
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Move ${item.title} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Move ${item.title} down`} disabled={index === current.items.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Remove ${item.title}`} onClick={() => change({ items: current.items.filter((i) => i._id !== item._id) })}><X className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
            </ul>
            <Input aria-label="Find a note to add" placeholder="Find a note to add" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul>
              {options.map((item) => (
                <li key={item._id}>
                  <button
                    type="button"
                    disabled={current.items.length >= 50}
                    className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-card"
                    onClick={async () => {
                      // The list has no highlights, so save to get the item with its layers.
                      const next = { ...current, items: [...current.items, { ...item, summary: "", highlights: [] }] };
                      setForm(next);
                      try {
                        const fresh = (await notebooksApi.update(id, { items: next.items.map((i) => i._id) })).data;
                        store(fresh);
                        const layers = new Map(fresh.items.map((i) => [i._id, i]));
                        setForm((now) => now && { ...now, items: now.items.map((i) => layers.get(i._id) ?? i) });
                      } catch (error) {
                        toast.error(message(error));
                      }
                    }}
                  >
                    <Plus className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{item.title}</span>
                  </button>
                </li>
              ))}
              {found.data && options.length === 0 && <li className="px-2 py-2 text-sm text-muted-foreground">{term ? "No other notes match." : "Nothing left to add."}</li>}
            </ul>
          </section>

          <section className="surface-card space-y-3 p-4">
            <h2 className="text-lg font-semibold">Share</h2>
            {notebook.share ? (
              <>
                {url ? (
                  <div className="flex gap-2">
                    <Input readOnly aria-label="Public link" value={url} onFocus={(e) => e.target.select()} />
                    <Button size="icon" variant="outline" aria-label="Copy link" onClick={() => void copy(url, "Link copied")}><Copy className="h-4 w-4" /></Button>
                  </div>
                ) : (
                  <p className="text-sm">The link still works but can't be shown again. Stop sharing, then create a new one.</p>
                )}
                <p className="text-sm text-muted-foreground">
                  Readers see your notebook as it was on {new Date(notebook.share.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}. Later changes stay private until you update it.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={linkBusy} onClick={() => void updateLink("updateShare")}>Update shared copy</Button>
                  <Button size="sm" variant="outline" disabled={linkBusy} onClick={() => ask("unshare")}>Stop sharing</Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">Only you can see this notebook.</p>
                <Button size="sm" disabled={linkBusy} onClick={() => ask("share")}><Link2 className="h-4 w-4" /> Create a link</Button>
              </>
            )}
          </section>
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => ask("delete")}><Trash2 className="h-4 w-4" /> Delete notebook</Button>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        loading={linkBusy}
        destructive={confirm !== "share"}
        {...(confirm === "share"
          ? { title: "Share this notebook?", confirmLabel: "Create link", description: "Anyone with the link can read your draft, your name, and each note's title, summary and highlights. Markdown and text notes are included in full. Your email, folders and tags are not shown.", onConfirm: () => void updateLink("share") }
          : confirm === "unshare"
            ? { title: "Stop sharing?", confirmLabel: "Stop sharing", description: "The link stops working at once. If you share again, the link will be a new one.", onConfirm: () => void updateLink("unshare") }
            : { title: "Delete this notebook?", confirmLabel: "Delete notebook", description: "Your draft will be gone and any link stops working. The notes stay in your library.", onConfirm: () => void remove() })}
      />
    </div>
  );
};

export default NotebookEditor;
