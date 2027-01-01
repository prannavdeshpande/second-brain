import { Fragment, type ReactNode } from "react";
/** Small, safe Markdown view: text only becomes React nodes, never raw HTML. */
const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((p, i) => p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") && p.length > 1 ? <code key={i} className="rounded-sm bg-surface-high px-1 font-mono text-[.9em]">{p.slice(1, -1)}</code> : /^\*[^*]+\*$/.test(p) ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>);
export const Markdown = ({ text }: { text: string }) => <div className="space-y-3 text-base leading-relaxed">{text.trim().split(/\n{2,}/).map((b, i) => {
  const h = /^(#{1,3}) (.*)/.exec(b), rows = b.split("\n");
  if (h) return <h3 key={i} className={h[1].length === 1 ? "text-xl font-semibold" : "text-lg font-semibold"}>{inline(h[2])}</h3>;
  if (rows.every((r) => /^- \[[ x]\] /.test(r))) return <ul key={i} className="space-y-1.5">{rows.map((r, j) => <li key={j} className="flex gap-2.5"><span aria-hidden="true" className={`mt-1.5 h-3.5 w-3.5 shrink-0 border ${r[3] === "x" ? "border-primary bg-button" : "border-border-strong"}`} /><span className={r[3] === "x" ? "text-muted-foreground line-through" : ""}>{inline(r.slice(6))}</span></li>)}</ul>;
  if (rows.every((r) => r.startsWith("- "))) return <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-primary">{rows.map((r, j) => <li key={j}>{inline(r.slice(2))}</li>)}</ul>;
  if (b.startsWith("> ")) return <blockquote key={i} className="border-y border-border py-3 text-lg">{inline(b.replace(/^> ?/gm, ""))}</blockquote>;
  return <p key={i}>{inline(b)}</p>;
})}</div>;
