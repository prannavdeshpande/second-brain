import type { Mark, MarkLevel } from "@/types/api";

const MAX_QUOTE = 5000;

/** Rebuild one level's marks from ranges: sorted, merged where they touch, blank ones dropped. */
function build(text: string, level: MarkLevel, ranges: Array<[number, number]>): Mark[] {
  const merged: Array<[number, number]> = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.flatMap(([start, end]) => {
    const parts: Mark[] = [];
    for (let at = start; at < end; at += MAX_QUOTE) {
      const stop = Math.min(at + MAX_QUOTE, end);
      const quote = text.slice(at, stop);
      if (quote.trim()) parts.push({ start: at, end: stop, level, quote });
    }
    return parts;
  });
}

const rangesOf = (marks: Mark[], level: MarkLevel) =>
  marks.filter((m) => m.level === level).map((m): [number, number] => [m.start, m.end]);

const sorted = (marks: Mark[]) => marks.sort((a, b) => a.start - b.start);

export function addMark(text: string, marks: Mark[], level: MarkLevel, start: number, end: number): Mark[] {
  return sorted([
    ...marks.filter((m) => m.level !== level),
    ...build(text, level, [...rangesOf(marks, level), [start, end]]),
  ]);
}

export function clearMarks(text: string, marks: Mark[], start: number, end: number): Mark[] {
  const cut = (level: MarkLevel) =>
    build(text, level, rangesOf(marks, level).flatMap(([a, b]): Array<[number, number]> =>
      b <= start || a >= end ? [[a, b]] : [[a, Math.min(b, start)] as [number, number], [Math.max(a, end), b] as [number, number]].filter(([x, y]) => x < y),
    ));
  return sorted([...cut("bold"), ...cut("highlight")]);
}

export interface Segment {
  start: number;
  text: string;
  bold: boolean;
  highlight: boolean;
}

/** Split the text wherever a mark starts or ends. */
export function segmentsOf(text: string, marks: Mark[]): Segment[] {
  const edges = [...new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.end])])].sort((a, b) => a - b);
  const covers = (level: MarkLevel, start: number, end: number) =>
    marks.some((m) => m.level === level && m.start <= start && m.end >= end);
  return edges.slice(0, -1).map((start, i) => ({
    start,
    text: text.slice(start, edges[i + 1]),
    bold: covers("bold", start, edges[i + 1]),
    highlight: covers("highlight", start, edges[i + 1]),
  }));
}
