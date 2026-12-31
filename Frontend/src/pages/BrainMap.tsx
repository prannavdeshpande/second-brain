import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, List, Maximize2, Minus, Network, Plus, Search } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Brain3D } from "@/components/Brain3D";
import { GraphCanvas, TONES, type GEdge, type GNode } from "@/components/GraphCanvas";
import { useWorkspace } from "@/components/layout/AppLayout";
import { contentApi } from "@/lib/api";

const BrainMap = () => {
  const go = useNavigate(), { folders, openAddContent } = useWorkspace(), { resolvedTheme } = useTheme();
  const q = useQuery({ queryKey: ["content", "graph"], queryFn: () => contentApi.listMine({ page: 1, limit: 100 }) });
  const [params] = useSearchParams(), [flat, setFlat] = useState(false), [tags, setTags] = useState(true), [list, setList] = useState(false), [find, setFind] = useState(""), [trail, setTrail] = useState<string[]>(() => (params.get("note") ? [params.get("note")!] : []));
  const api = useRef<{ zoom: (f: number) => void; fit: () => void } | null>(null), focus = trail[trail.length - 1] ?? null;
  const items = useMemo(() => q.data?.data ?? [], [q.data]);
  const { nodes, edges } = useMemo(() => {
    const nodes: GNode[] = [], edges: GEdge[] = [], group = new Map(folders.map((f, i) => [f._id, i]));
    const add = (id: string, kind: GNode["kind"], label: string, g: number, x: number, y: number) => { const n = { id, kind, label, degree: 0, group: g, x, y, vx: 0, vy: 0, r: 8 } as GNode; nodes.push(n); return n; };
    folders.forEach((f, i) => { const a = (i / folders.length) * 6.283 - 2.3; if (items.some((c) => c.folder === f._id)) add("f" + f._id, "folder", f.name, i, Math.cos(a) * 130, Math.sin(a) * 170); });
    items.forEach((c, i) => { const g = c.folder ? group.get(c.folder) ?? -1 : -1, home = nodes.find((n) => n.id === "f" + c.folder), a = i * 2.4; add(c._id, "content", c.title, g, (home?.x ?? 0) + Math.cos(a) * 60, (home?.y ?? 0) + Math.sin(a) * 60).fav = c.isFavorite; if (home) edges.push({ source: home.id, target: c._id }); });
    if (tags) { const use = new Map<string, string[]>(); items.forEach((c) => c.tags.forEach((t) => use.set(t, [...(use.get(t) ?? []), c._id]))); [...use].filter(([, u]) => u.length > 1).forEach(([t, u], i) => { add("#" + t, "tag", "#" + t, -1, Math.cos(i) * 30, Math.sin(i) * 30); u.forEach((c) => edges.push({ source: c, target: "#" + t })); }); }
    edges.forEach((e) => nodes.forEach((n) => { if (n.id === e.source || n.id === e.target) n.degree++; }));
    nodes.forEach((n) => { n.r = n.kind === "folder" ? 15 + Math.min(9, n.degree) : n.kind === "tag" ? 5 : 7 + Math.min(6, n.degree * 1.4); });
    return { nodes, edges };
  }, [items, folders, tags]);
  const matches = useMemo(() => { const s = find.trim().toLowerCase(); return s ? new Set(nodes.filter((n) => n.label.toLowerCase().includes(s)).map((n) => n.id)) : null; }, [find, nodes]);
  const node = nodes.find((n) => n.id === focus), item = items.find((c) => c._id === focus);
  useEffect(() => { if (focus && !node && items.length) setTrail([]); }, [focus, node, items.length]);
  const cloud = useMemo(() => ({ points: nodes.filter((n) => n.kind === "content").map((n) => ({ id: n.id, label: n.label, group: n.group })), links: items.flatMap((a, i) => items.slice(i + 1).filter((b) => a.tags.some((t) => b.tags.includes(t))).map((b): [string, string] => [a._id, b._id])), names: folders.map((f) => f.name) }), [nodes, items, folders]);
  const solid = !flat && !focus && !find.trim();
  const linked = node ? nodes.filter((n) => edges.some((e) => (e.source === node.id && e.target === n.id) || (e.target === node.id && e.source === n.id))) : [];
  const pick = (id: string | null) => setTrail((t) => (id === null ? [] : t[t.length - 1] === id ? t : [...t, id]));
  const tone = (n: GNode) => (n.group < 0 ? undefined : TONES[resolvedTheme === "dark" ? "dark" : "light"][n.group % 6]);
  const icon = "flex h-11 w-11 items-center justify-center rounded border border-border bg-card text-foreground hover:bg-surface-high";
  return (
    <div className="-mx-4 -my-6 flex flex-col sm:mx-0 sm:my-0" style={{ height: "calc(100dvh - 57px)", minHeight: 440 }}>
      <div className="flex items-center gap-2 px-4 py-3 sm:px-0">
        <h1 className="mr-auto text-2xl font-bold">Your brain</h1>
        <div className="flex rounded border border-border bg-card p-0.5" role="group" aria-label="View">{[["3D", false], ["Flat", true]].map(([l, v]) => <button key={String(l)} aria-pressed={flat === v} onClick={() => { setFlat(v as boolean); setList(false); setTrail([]); }} className={`h-10 rounded-sm px-3 text-sm font-medium ${flat === v ? "bg-foreground text-background" : ""}`}>{l}</button>)}</div>
        <button className={icon} aria-pressed={list} aria-label={list ? "Show map" : "Show list"} onClick={() => setList(!list)}>{list ? <Network className="h-5 w-5" /> : <List className="h-5 w-5" />}</button>
      </div>
      <div className="flex gap-2 px-4 pb-3 sm:px-0">
        <label className="flex h-11 flex-1 items-center gap-2 rounded border border-border bg-card px-3"><Search className="h-4 w-4 text-muted-foreground" /><input id="map-find" aria-label="Find a note" placeholder="Find a note" value={find} onChange={(e) => { setTrail([]); setFind(e.target.value); }} className="w-full bg-transparent text-base outline-none" /></label>
        <button aria-pressed={tags} onClick={() => setTags(!tags)} className={`h-11 rounded border px-4 text-sm font-medium ${tags ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>Tags</button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {q.isLoading ? <p className="p-8 text-center text-muted-foreground">Drawing your map…</p> : q.isError ? <div className="p-8 text-center"><p className="mb-3">Your notes couldn't be loaded.</p><Button onClick={() => q.refetch()}>Try again</Button></div>
        : !items.length ? <div className="p-8 text-center"><p className="mb-3">Save your first note and it will appear here.</p><Button onClick={() => openAddContent("note")}>Write a note</Button></div>
        : list ? <ul className="h-full overflow-y-auto px-4 sm:px-0">{nodes.filter((n) => !matches || matches.has(n.id)).map((n) => <li key={n.id}><button className="flex min-h-12 w-full items-center gap-3 border-b border-border text-left" onClick={() => { setList(false); pick(n.id); }}><span className="h-3 w-3 shrink-0 rounded-full bg-muted-foreground" style={{ background: tone(n) }} /><span className="flex-1 py-2">{n.label}</span><span className="text-sm text-muted-foreground">{n.degree} link{n.degree === 1 ? "" : "s"}</span></button></li>)}</ul>
        : <>
          {solid ? <Brain3D labels points={cloud.points} links={cloud.links} folders={cloud.names} onPick={pick} /> : <GraphCanvas nodes={nodes} edges={edges} focus={focus} matches={matches} onPick={pick} api={api} />}
          {solid && <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm text-muted-foreground">Drag to turn. Tap a light to open it.</p>}
          {matches && !matches.size && <p className="absolute inset-x-0 top-6 text-center text-sm">Nothing matches “{find}”.</p>}
          {!node && !solid && <div className="absolute bottom-4 right-4 flex gap-2"><button className={icon} aria-label="Zoom out" onClick={() => api.current?.zoom(0.75)}><Minus className="h-5 w-5" /></button><button className={icon} aria-label="Zoom in" onClick={() => api.current?.zoom(1.35)}><Plus className="h-5 w-5" /></button><button className={icon} aria-label="Show everything" onClick={() => api.current?.fit()}><Maximize2 className="h-5 w-5" /></button></div>}
          {node && <section aria-label={node.label} className="absolute inset-x-3 bottom-3 rounded-lg border border-border bg-card p-4 shadow-large sm:left-auto sm:w-96">
            <div className="flex items-start gap-3"><button className={icon + " shrink-0"} aria-label="Back" onClick={() => setTrail(trail.slice(0, -1))}><ArrowLeft className="h-5 w-5" /></button><div className="min-w-0 flex-1"><h2 className="text-lg font-bold leading-tight">{node.label}</h2><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item?.description || `${linked.length} connected ${linked.length === 1 ? "item" : "items"}`}</p></div></div>
            <div className="mt-3 flex gap-2 overflow-x-auto">{linked.map((n) => <button key={n.id} onClick={() => pick(n.id)} className="h-9 max-w-[220px] shrink-0 truncate rounded border border-border px-3 text-sm" style={{ color: tone(n) }}>{n.label}</button>)}</div>
            <div className="mt-3 flex gap-2">{item ? <><Button className="h-11 flex-1" onClick={() => go(`/library/${item._id}`)}>Open note</Button><Button variant="outline" className="h-11 flex-1" onClick={() => go(`/ask?about=${item._id}`)}>Ask about it</Button></> : <Button className="h-11 flex-1" onClick={() => go(node.kind === "folder" ? `/library?folder=${node.id.slice(1)}` : `/library?tag=${encodeURIComponent(node.label.slice(1))}`)}>Open in library</Button>}</div>
          </section>}
        </>}
      </div>
    </div>
  );
};
export default BrainMap;
