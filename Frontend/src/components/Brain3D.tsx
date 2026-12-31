import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { TONES } from "@/components/GraphCanvas";

export interface Point3 { id: string; label: string; group: number }
interface Props { points: Point3[]; links?: [string, string][]; folders?: string[]; onPick?: (id: string) => void; labels?: boolean; className?: string }
type V = [number, number, number];

const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Points along the folds of a brain: two halves, the cerebellum behind and the stem below. */
const shape = (() => {
  const out: V[] = [];
  for (let i = 0; out.length < 2300 && i < 40000; i++) {
    const a = rnd(i) * Math.PI * 2, y0 = rnd(i + 0.37) * 2 - 1, s = Math.sqrt(1 - y0 * y0), ux = Math.cos(a) * s, uz = Math.sin(a) * s;
    const wave = Math.sin(uz * 8.5 + 2.1 * Math.sin(y0 * 5 + ux * 3)) + Math.sin(y0 * 9 + 2.3 * Math.sin(uz * 5.5 - ux * 2));
    if (Math.abs(wave) > 0.42 && rnd(i + 0.71) > 0.07) continue;
    const taper = 1 - 0.16 * Math.max(0, uz), side = Math.sign(ux || 1);
    let y = y0 * 0.86 * (1 - 0.13 * uz * uz); if (y < -0.3) y = -0.3 + (y + 0.3) * 0.42;
    out.push([ux * 0.8 * taper + side * 0.055, y + 0.08, uz * 1.14]);
  }
  for (let i = 0; i < 420; i++) { const a = rnd(i + 0.13) * Math.PI * 2, y0 = Math.round((rnd(i + 0.59) * 2 - 1) * 6) / 6, s = Math.sqrt(1 - y0 * y0); out.push([Math.cos(a) * s * 0.5, y0 * 0.24 - 0.5, Math.sin(a) * s * 0.34 - 0.74]); }
  for (let i = 0; i < 170; i++) { const a = rnd(i + 0.23) * Math.PI * 2, t = rnd(i + 0.83); out.push([Math.cos(a) * (0.15 - t * 0.04), -0.42 - t * 0.52, Math.sin(a) * 0.14 - 0.36 - t * 0.12]); }
  return out;
})();

/** Notes shown as lit points inside a slowly turning brain. Drag to turn it, tap a point to open it. */
export const Brain3D = ({ points, links = [], folders = [], onPick, labels = false, className = "" }: Props) => {
  const ref = useRef<HTMLCanvasElement>(null), { resolvedTheme } = useTheme(), pick = useRef(onPick); pick.current = onPick;
  useEffect(() => {
    const c = ref.current!, x = c.getContext("2d")!, dark = resolvedTheme !== "light", tone = TONES[dark ? "dark" : "light"], still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dust = shape, n = Math.max(1, ...points.map((p) => p.group + 1));
    const lobe = (g: number): V => { const a = (g / n) * Math.PI * 2 + 0.6; return [Math.cos(a) * 0.46, g % 2 ? 0.26 : 0.02, Math.sin(a) * 0.66]; };
    const at = new Map<string, V>(), seen: Record<number, number> = {};
    points.forEach((p, i) => { const k = (seen[p.group] = (seen[p.group] ?? 0) + 1), l: V = p.group < 0 ? [0, 0.45, 0] : lobe(p.group), a = k * 2.4, r = 0.13 + 0.085 * Math.sqrt(k); at.set(p.id, [l[0] + Math.cos(a) * r, l[1] + (rnd(i + 5) - 0.5) * 0.42, l[2] + Math.sin(a) * r]); });
    let w = 0, h = 0, id = 0, yaw = 1.15, pitch = 0.16, vy = 0, last = 0, held = false, moved = 0, lx = 0, ly = 0, vis = true, spots: { id: string; x: number; y: number; r: number }[] = [];
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; x.setTransform(d, 0, 0, d, 0, 0); if (still) draw(0); };
    const draw = (t: number) => {
      const R = Math.min(w / 2.5, h / 2.15), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), breathe = still ? 1 : 1 + 0.012 * Math.sin(t / 1100);
      const P = (v: V) => { const X = v[0] * cy + v[2] * sy, Z = -v[0] * sy + v[2] * cy, Y = v[1] * cp - Z * sp, D = v[1] * sp + Z * cp, k = (3.4 / (3.4 - D)) * breathe; return [w / 2 + X * R * k, h / 2 - Y * R * k + R * 0.04, D, k]; };
      x.clearRect(0, 0, w, h);
      x.fillStyle = dark ? "#C9CFCC" : "#2A3030";
      for (const d of dust) { const [a, b, z, k] = P(d), f = (z + 1.25) / 2.5; x.globalAlpha = Math.max(0.05, f * f * (dark ? 0.8 : 0.7)); const s = 0.6 + f * 1.1 * k; x.fillRect(a - s / 2, b - s / 2, s, s); }
      const pos = new Map(points.map((p) => [p.id, P(at.get(p.id)!)])), group = new Map(points.map((p) => [p.id, p.group]));
      const col = (g: number) => (g < 0 ? (dark ? "#AEB4B1" : "#5C6461") : tone[g % tone.length]);
      links.forEach(([a, b], i) => { const p = pos.get(a), q = pos.get(b); if (!p || !q) return; const f = (p[2] + q[2] + 2) / 4; x.globalAlpha = 0.12 + 0.4 * Math.max(0, f); x.strokeStyle = col(group.get(a)!); x.lineWidth = 1; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke();
        if (!still && i % 2 === 0) { const u = (t / 2600 + i * 0.23) % 1; x.globalAlpha = Math.sin(u * Math.PI) * 0.9; x.fillStyle = dark ? "#fff" : "#121414"; x.beginPath(); x.arc(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, 1.5, 0, 7); x.fill(); } });
      spots = [];
      const sorted = [...points].sort((a, b) => pos.get(a.id)![2] - pos.get(b.id)![2]);
      for (const p of sorted) { const [a, b, z, k] = pos.get(p.id)!, f = Math.min(1, Math.max(0, (z + 1) / 2)), r = Math.max(2.5, R * 0.034 * k * (0.7 + f * 0.6)), C = col(p.group);
        const g = x.createRadialGradient(a, b, 0, a, b, r * 4); g.addColorStop(0, C + (dark ? "88" : "55")); g.addColorStop(1, C + "00"); x.globalAlpha = 0.35 + f * 0.65; x.fillStyle = g; x.beginPath(); x.arc(a, b, r * 4, 0, 7); x.fill();
        x.fillStyle = C; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill();
        const s = x.createRadialGradient(a - r * 0.35, b - r * 0.4, 0, a, b, r); s.addColorStop(0, "rgba(255,255,255,.8)"); s.addColorStop(0.45, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.35)"); x.fillStyle = s; x.fill(); spots.push({ id: p.id, x: a, y: b, r }); }
      if (labels) { const used: number[][] = [], put = (s: string, a: number, b: number, color: string, big: boolean) => { x.font = `${big ? 700 : 500} ${big ? 16 : 13}px ${big ? '"Familjen Grotesk"' : '"Atkinson Hyperlegible Next"'},sans-serif`; const m = x.measureText(s).width / 2 + 3, box = [a - m, b, a + m, b + (big ? 18 : 15)]; if (box[0] < 4 || box[2] > w - 4 || used.some((u) => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1])) return; used.push(box); x.textAlign = "center"; x.textBaseline = "top"; x.lineJoin = "round"; x.lineWidth = 4; x.strokeStyle = dark ? "#0B0C0C" : "#F4F5F3"; x.strokeText(s, a, b); x.fillStyle = color; x.fillText(s, a, b); };
        folders.forEach((f, g) => { if (!seen[g]) return; const l = lobe(g), [a, b, z] = P([l[0] * 1.35, l[1] + 0.42, l[2] * 1.35]); x.globalAlpha = Math.max(0.35, (z + 1.3) / 2.2); put(f, a, b - 8, col(g), true); });
        [...sorted].reverse().slice(0, 5).forEach((p) => { const [a, b, z, k] = pos.get(p.id)!; if (z < 0.1) return; x.globalAlpha = 1; put(p.label.length > 26 ? p.label.slice(0, 25) + "…" : p.label, a, b + R * 0.04 * k + 4, dark ? "#F2F3F1" : "#121414", false); }); }
      x.globalAlpha = 1;
    };
    const loop = (t: number) => { const dt = Math.min(50, t - last); last = t; if (vis && !document.hidden) { if (!held) { yaw += dt * 0.00022 + vy; vy *= 0.94; } draw(t); } id = requestAnimationFrame(loop); };
    const down = (e: PointerEvent) => { held = true; moved = 0; lx = e.clientX; ly = e.clientY; c.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!held) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy); yaw += dx * 0.009; vy = dx * 0.0016; pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * 0.006)); if (still) draw(0); };
    const up = (e: PointerEvent) => { if (!held) return; held = false; if (e.type !== "pointerup" || moved > 8 || !pick.current) return; const b = c.getBoundingClientRect(), X = e.clientX - b.left, Y = e.clientY - b.top; const hit = spots.map((s) => ({ s, d: Math.hypot(s.x - X, s.y - Y) - s.r })).filter((q) => q.d < 20).sort((p, q) => p.d - q.d)[0]; if (hit) pick.current(hit.s.id); };
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; }); io.observe(c);
    const ro = new ResizeObserver(size); ro.observe(c); size(); if (!still) id = requestAnimationFrame(loop);
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    return () => { cancelAnimationFrame(id); io.disconnect(); ro.disconnect(); c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); };
  }, [points, links, folders, labels, resolvedTheme]);
  return <canvas ref={ref} role="img" aria-label="Your notes as points of light inside a turning brain" className={"block h-full w-full cursor-grab active:cursor-grabbing " + className} style={{ touchAction: labels ? "none" : "pan-y" }} />;
};
