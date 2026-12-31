import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";

export interface GNode { id: string; kind: "content" | "folder" | "tag"; label: string; degree: number; group: number; x: number; y: number; vx: number; vy: number; r: number; fav?: boolean }
export interface GEdge { source: string; target: string }
interface Props { nodes: GNode[]; edges: GEdge[]; focus: string | null; matches: Set<string> | null; onPick: (id: string | null) => void; api: React.MutableRefObject<{ zoom: (f: number) => void; fit: () => void } | null> }

export const TONES = {
  dark: ["#FF8A66", "#72E0D8", "#F3D27A", "#E8E2D2", "#A6DE8E", "#E3B7F5"],
  light: ["#AD310B", "#0A6B70", "#8A5A00", "#5C5648", "#3D6B1A", "#7A3E9A"],
};
const wrap = (s: string, max = 18) => { const out = [""]; for (const w of s.split(" ")) { const l = out.length - 1; if ((out[l] + " " + w).trim().length > max && out[l]) out.push(w); else out[l] = (out[l] + " " + w).trim(); } if (out.length > 2) { out.length = 2; out[1] += "…"; } return out; };

export const GraphCanvas = ({ nodes, edges, focus, matches, onPick, api }: Props) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ focus, matches, onPick }); live.current = { focus, matches, onPick };
  const wake = useRef<(id: string | null) => void>(() => {});
  const { resolvedTheme } = useTheme();
  useEffect(() => { wake.current(focus); }, [focus]);
  useEffect(() => { if (matches?.size) wake.current([...matches][0]); }, [matches]);

  useEffect(() => {
    const c = ref.current!, x = c.getContext("2d")!, dark = resolvedTheme === "dark", tone = TONES[dark ? "dark" : "light"];
    const ink = dark ? "#F2F3F1" : "#121414", base = dark ? "#0B0C0C" : "#F4F5F3", still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const by = new Map(nodes.map((n) => [n.id, n])), near = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set([n.id])]));
    const links = edges.map((e, i) => ({ a: by.get(e.source)!, b: by.get(e.target)!, i })).filter((l) => l.a && l.b);
    links.forEach((l) => { near.get(l.a.id)!.add(l.b.id); near.get(l.b.id)!.add(l.a.id); });
    let w = c.clientWidth, h = c.clientHeight, id = 0;
    const aspect = Math.min(1.6, Math.max(0.62, w / h));
    // Settle the layout before the first frame, so the map never jumps about.
    const step = (heat: number) => {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]; n.vx -= n.x * (0.012 / aspect) * heat; n.vy -= n.y * 0.012 * aspect * heat;
        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j], dx = m.x - n.x || 0.1, dy = m.y - n.y || 0.1, d2 = Math.max(120, dx * dx + dy * dy), d = Math.sqrt(d2);
          const f = ((n.kind === "folder" && m.kind === "folder" ? 15000 : 4200) / d2) * heat + Math.max(0, n.r + m.r + 34 - d) * 0.06;
          n.vx -= (dx / d) * f; n.vy -= (dy / d) * f; m.vx += (dx / d) * f; m.vy += (dy / d) * f;
        }
      }
      for (const { a, b } of links) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 78) * 0.05 * heat; a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f; }
      for (const n of nodes) { n.vx *= 0.8; n.vy *= 0.8; n.x += n.vx; n.y += n.vy; }
    };
    for (let i = 0; i < 420; i++) step(1 - i / 460);

    const cam = { x: 0, y: 0, z: 0.4 }, to = { x: 0, y: 0, z: 1 };
    const frame = (ns: GNode[], max: number, bottom = 0) => {
      if (!ns.length) return;
      const l = Math.min(...ns.map((n) => n.x - n.r)) - 46, r = Math.max(...ns.map((n) => n.x + n.r)) + 46, t = Math.min(...ns.map((n) => n.y - n.r)) - 26, b = Math.max(...ns.map((n) => n.y + n.r)) + 46;
      to.z = Math.min(max, w / (r - l), (h - 56 - bottom) / (b - t)); to.x = (l + r) / 2; to.y = (t + b) / 2 + (bottom - 40) / 2 / to.z;
    };
    const fit = () => frame(nodes, 1.7, 64);
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; x.setTransform(d, 0, 0, d, 0, 0); fit(); };
    size(); if (still) Object.assign(cam, to);
    const ro = new ResizeObserver(size); ro.observe(c);
    wake.current = (n) => { if (n && by.has(n)) frame([...near.get(n)!].map((k) => by.get(k)!), 1.9, live.current.focus ? Math.min(250, h * 0.56) : 0); else fit(); };
    if (live.current.focus) wake.current(live.current.focus);
    api.current = { zoom: (f) => { to.z = Math.min(4, Math.max(0.25, to.z * f)); }, fit };

    const fade = new Map(nodes.map((n) => [n.id, 1]));
    const pos = (n: GNode, t: number) => { const k = still ? 0 : n.kind === "folder" ? 1.5 : 3; return [(n.x + Math.sin(t / 2300 + n.x) * k - cam.x) * cam.z + w / 2, (n.y + Math.cos(t / 2700 + n.y) * k - cam.y) * cam.z + h / 2]; };
    const draw = (t: number) => {
      const e = still ? 1 : 0.09; cam.x += (to.x - cam.x) * e; cam.y += (to.y - cam.y) * e; cam.z += (to.z - cam.z) * e;
      const { focus: f, matches: m } = live.current, lit = f && near.get(f) ? near.get(f)! : m;
      nodes.forEach((n) => { const goal = !lit || lit.has(n.id) ? 1 : 0.13, v = fade.get(n.id)!; fade.set(n.id, v + (goal - v) * (still ? 1 : 0.12)); });
      x.clearRect(0, 0, w, h);
      const P = new Map(nodes.map((n) => [n.id, pos(n, t)]));
      // Each folder's territory
      for (const n of nodes) if (n.kind !== "tag") {
        const [px, py] = P.get(n.id)!, R = (n.kind === "folder" ? 120 : 66) * cam.z, g = x.createRadialGradient(px, py, 0, px, py, R);
        if (n.group < 0) continue;
        x.globalAlpha = fade.get(n.id)! * (dark ? 0.2 : 0.17); g.addColorStop(0, tone[n.group % tone.length]); g.addColorStop(1, tone[n.group % tone.length] + "00"); x.fillStyle = g; x.beginPath(); x.arc(px, py, R, 0, 7); x.fill();
      }
      const col = (n: GNode) => (n.group < 0 ? (dark ? "#AEB4B1" : "#5C6461") : tone[n.group % tone.length]);
      for (const { a, b, i } of links) {
        const [ax, ay] = P.get(a.id)!, [bx, by_] = P.get(b.id)!, al = Math.min(fade.get(a.id)!, fade.get(b.id)!), hot = f && (a.id === f || b.id === f);
        const bend = (i % 2 ? 1 : -1) * 0.12, mx = (ax + bx) / 2 - (by_ - ay) * bend, my = (ay + by_) / 2 + (bx - ax) * bend;
        const g = x.createLinearGradient(ax, ay, bx, by_); g.addColorStop(0, col(a)); g.addColorStop(1, col(b));
        x.globalAlpha = al * (hot ? 0.95 : b.kind === "tag" || a.kind === "tag" ? 0.34 : 0.6); x.strokeStyle = g; x.lineWidth = hot ? 2.4 : 1.3; x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo(mx, my, bx, by_); x.stroke();
        if (!still && (hot || (!lit && i % 3 === 0))) { const q = (t / (hot ? 1500 : 4200) + i * 0.37) % 1, u = 1 - q; x.globalAlpha = al * Math.sin(q * Math.PI); x.fillStyle = ink; x.beginPath(); x.arc(u * u * ax + 2 * u * q * mx + q * q * bx, u * u * ay + 2 * u * q * my + q * q * by_, hot ? 2.6 : 1.8, 0, 7); x.fill(); }
      }
      for (const n of nodes) {
        const [px, py] = P.get(n.id)!, r = Math.max(n.kind === "tag" ? 3.5 : 6, n.r * Math.min(1.5, Math.max(0.72, cam.z))); x.globalAlpha = fade.get(n.id)!;
        if (n.id === f) { const s = still ? 0 : (t / 1600) % 1; x.strokeStyle = col(n); x.lineWidth = 2; x.globalAlpha *= 1 - s; x.beginPath(); x.arc(px, py, r + 5 + s * 16, 0, 7); x.stroke(); x.globalAlpha = 1; }
        x.beginPath();
        if (n.kind === "tag") { x.moveTo(px, py - r - 1); x.lineTo(px + r + 1, py); x.lineTo(px, py + r + 1); x.lineTo(px - r - 1, py); x.closePath(); x.fillStyle = base; x.fill(); x.strokeStyle = col(n); x.lineWidth = 1.6; x.stroke(); }
        else if (n.kind === "folder") { x.arc(px, py, r, 0, 7); x.fillStyle = base; x.fill(); x.strokeStyle = col(n); x.lineWidth = 3; x.stroke(); x.fillStyle = col(n); x.font = `700 ${Math.round(r * 0.95)}px "Familjen Grotesk",sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(n.degree), px, py + 1); }
        else { x.arc(px, py, r, 0, 7); x.fillStyle = col(n); x.fill(); const s = x.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.05, px, py, r); s.addColorStop(0, "rgba(255,255,255,.75)"); s.addColorStop(0.4, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.38)"); x.fillStyle = s; x.fill(); if (n.fav) { x.strokeStyle = col(n); x.lineWidth = 1.5; x.beginPath(); x.arc(px, py, r + 4, 0, 7); x.stroke(); } }
      }
      // Labels: most important first, and only where they don't collide.
      const boxes: number[][] = nodes.filter((n) => n.kind !== "tag").map((n) => { const [px, py] = P.get(n.id)!, r = n.r * cam.z * 0.8; return [px - r, py - r, px + r, py + r, 1]; });
      const rank = (n: GNode) => (n.id === f ? 0 : lit?.has(n.id) ? 1 : n.kind === "folder" ? 2 : n.kind === "content" ? 4 - n.degree / 10 : 5);
      x.textAlign = "center"; x.textBaseline = "top"; x.lineJoin = "round";
      for (const n of [...nodes].sort((a, b) => rank(a) - rank(b))) {
        if (fade.get(n.id)! < 0.5) continue;
        const [px, py] = P.get(n.id)!, big = n.kind === "folder", fs = big ? 15 : n.kind === "tag" ? 12 : 12.5, lines = n.kind === "content" ? wrap(n.label) : [n.label];
        x.font = `${big ? 700 : 500} ${fs}px ${big ? '"Familjen Grotesk"' : '"Atkinson Hyperlegible Next"'},sans-serif`;
        const tw = Math.max(...lines.map((s) => x.measureText(s).width)) / 2, top = py + Math.max(6, n.r * Math.min(1.5, Math.max(0.72, cam.z))) + (n.fav ? 7 : 5), bx = [px - tw - 2, top, px + tw + 2, top + lines.length * (fs + 2)];
        if (n.id !== f && (bx[0] < 2 || bx[2] > w - 2 || boxes.some((b) => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1]))) continue;
        boxes.push(bx); x.globalAlpha = fade.get(n.id)!; x.strokeStyle = base; x.lineWidth = 4; x.fillStyle = big || n.kind === "tag" ? col(n) : ink;
        lines.forEach((s, i) => { x.strokeText(s, px, top + i * (fs + 2)); x.fillText(s, px, top + i * (fs + 2)); });
      }
      x.globalAlpha = 1; id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);

    const pts = new Map<number, number[]>(); let moved = 0, grab: GNode | null = null, gap = 0;
    const at = (e: PointerEvent | WheelEvent) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const hit = ([px, py]: number[]) => { let best: GNode | null = null, bd = 1e9; for (const n of nodes) { const [nx, ny] = pos(n, performance.now()), d = Math.hypot(nx - px, ny - py) - n.r * cam.z * 0.5; if (d < 24 && d < bd) { bd = d; best = n; } } return best; };
    const down = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) { moved = 0; grab = hit(at(e)); } else { moved = 99; grab = null; const [p, q] = [...pts.values()]; gap = Math.hypot(p[0] - q[0], p[1] - q[1]); } };
    const move = (e: PointerEvent) => {
      const p = at(e), o = pts.get(e.pointerId); if (!o) { c.style.cursor = hit(p) ? "pointer" : "grab"; return; }
      pts.set(e.pointerId, p); const dx = p[0] - o[0], dy = p[1] - o[1]; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size > 1) { const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); to.z = Math.min(4, Math.max(0.25, (to.z * g) / (gap || g))); cam.z = to.z; gap = g; }
      else if (moved > 8) { if (grab) { grab.x += dx / cam.z; grab.y += dy / cam.z; } else { to.x -= dx / cam.z; to.y -= dy / cam.z; cam.x = to.x; cam.y = to.y; } }
    };
    const up = (e: PointerEvent) => { if (!pts.delete(e.pointerId)) return; if (e.type === "pointerup" && moved <= 8) live.current.onPick(grab?.id ?? null); if (!pts.size) grab = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); to.z = Math.min(4, Math.max(0.25, to.z * Math.exp(-e.deltaY / 500))); };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); c.addEventListener("wheel", wheel, { passive: false });
    return () => { cancelAnimationFrame(id); ro.disconnect(); c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); c.removeEventListener("wheel", wheel); };
  }, [nodes, edges, resolvedTheme, api]);
  return <canvas ref={ref} role="img" aria-label="Map of your notes. Use the List view for a text version." className="absolute inset-0 h-full w-full touch-none" />;
};
