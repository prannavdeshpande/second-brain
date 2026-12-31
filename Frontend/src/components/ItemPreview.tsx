import React, { Suspense, lazy, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AiText } from "@/components/AiText";
import { PageState } from "@/components/common/PageState";
import { Button } from "@/components/ui/button";
import { useOriginal } from "@/hooks/useOriginal";
import { contentApi } from "@/lib/api";
import { formatBytes, isAudioExtension, isImageExtension, VIDEO_EXTS } from "@/lib/format";
import { UNSETTLED_STATUSES, type ContentItem } from "@/types/api";

const PdfView = lazy(() => import("@/components/PdfView"));

const LARGE = 10 * 1024 * 1024;
const MAX_ROWS = 500;

const Table: React.FC<{ rows: string[][] }> = ({ rows }) => (
  <div className="overflow-x-auto rounded-lg border border-border">
    <table className="text-sm">
      <tbody>
        {rows.slice(0, MAX_ROWS).map((row, i) => (
          <tr key={i} className="border-b border-border last:border-0">
            {row.map((cell, j) => <td key={j} dir="auto" className="whitespace-nowrap px-3 py-1.5">{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
    {rows.length > MAX_ROWS && <p className="p-3 text-sm text-muted-foreground">Showing the first {MAX_ROWS} rows.</p>}
  </div>
);

/** One line of a CSV file. Values that hold a line break are rare enough to be split. */
const csvCells = (line: string) =>
  Array.from(line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g), (m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'))
    .slice(0, -1);

/** What was read from an item: a page, an office file, an ebook, or what AI saw and heard. */
export const ItemText: React.FC<{ item: ContentItem; written?: boolean }> = ({ item, written }) => {
  const waiting = Boolean(item.status && UNSETTLED_STATUSES.has(item.status));
  const query = useQuery({
    queryKey: ["content-text", item._id, item.updatedAt],
    queryFn: async () => (await contentApi.text(item._id)).data,
    enabled: !waiting,
    retry: false,
  });
  if (waiting) return <p className="text-sm text-muted-foreground">This is still being read. It will appear here soon.</p>;
  if (query.isError) return <PageState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <PageState />;

  const { text, truncated } = query.data;
  const lines = text.split("\n").filter(Boolean);
  return (
    <div className="space-y-4">
      {written || item.fileType === "md" ? (
        <AiText className="text-base">{text}</AiText>
      ) : item.fileType === "csv" ? (
        <Table rows={lines.map(csvCells)} />
      ) : item.fileType === "xlsx" ? (
        <Table rows={lines.map((line) => line.split(" | "))} />
      ) : (
        <div dir="auto" className="max-w-prose whitespace-pre-wrap break-words text-base leading-relaxed">{text}</div>
      )}
      {truncated && <p className="text-sm text-muted-foreground">This is only the first part of a very long text.</p>}
    </div>
  );
};

/** Shows an uploaded file of any type. */
export const FilePreview: React.FC<{ item: ContentItem }> = ({ item }) => {
  const ext = (item.fileType ?? "").toLowerCase();
  const image = isImageExtension(ext);
  const audio = isAudioExtension(ext);
  const video = VIDEO_EXTS.has(ext);
  const media = image || audio || video || ext === "pdf";
  // On a phone's connection a large file should be the person's choice.
  const [wanted, setWanted] = useState((item.size ?? 0) <= LARGE);
  const [unplayable, setUnplayable] = useState(false);
  const { data, url, isError, error, refetch } = useOriginal(item, media && wanted);

  if (!media) return <ItemText item={item} />;
  if (!wanted) {
    return <Button variant="outline" onClick={() => setWanted(true)}>Show this file ({formatBytes(item.size)})</Button>;
  }
  if (isError) return <PageState error={error} onRetry={() => void refetch()} />;
  if (!data || !url) return <PageState />;

  if (ext === "pdf") return <Suspense fallback={<PageState />}><PdfView file={data} /></Suspense>;
  if (unplayable) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          This browser can&apos;t show .{ext} files. Here is what was read from it. You can also download the original.
        </p>
        <ItemText item={item} written />
      </div>
    );
  }
  const broken = () => setUnplayable(true);
  if (image) return <img src={url} alt={item.title} onError={broken} className="mx-auto max-h-[80vh] max-w-full rounded-lg object-contain" />;
  if (audio) return <audio controls src={url} onError={broken} className="w-full" />;
  return <video controls playsInline src={url} onError={broken} className="max-h-[80vh] w-full rounded-lg bg-black" />;
};
