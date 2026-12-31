import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
// The version for older browsers too, because phones are often a few years behind.
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { PageState } from "@/components/common/PageState";

GlobalWorkerOptions.workerSrc = worker;
// Copied by vite.config.ts. Needed for scans, and for text in fonts that are not in the file.
const ASSETS = {
  cMapUrl: "/pdfjs/cmaps/",
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
};

const Page: React.FC<{ pdf: PDFDocumentProxy; number: number; width: number }> = ({ pdf, number, width }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(1.414);

  // Only pages close to the screen are drawn: a long document would fill a phone's memory.
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "800px" });
    if (canvas.current) seen.observe(canvas.current);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !near) return;
    let stop = () => {};
    let stopped = false;
    void pdf.getPage(number).then((page) => {
      if (stopped) return;
      const size = page.getViewport({ scale: 1 });
      setRatio(size.height / size.width);
      const viewport = page.getViewport({ scale: (width / size.width) * Math.min(window.devicePixelRatio || 1, 2) });
      target.width = viewport.width;
      target.height = viewport.height;
      const task = page.render({ canvas: target, viewport });
      stop = () => task.cancel();
      task.promise.catch(() => {}); // cancelled
    }).catch(() => {});
    return () => {
      stopped = true;
      stop();
      target.width = 0; // gives the memory back
    };
  }, [near, number, pdf, width]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`Page ${number}`}
      style={{ width, height: width * ratio }}
      className="block bg-white shadow-sm"
    />
  );
};

/** Draws a PDF itself, because browsers on phones can't show one inside a page. */
const PdfView: React.FC<{ file: Blob }> = ({ file }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let task: ReturnType<typeof getDocument> | undefined;
    let stopped = false;
    void file.arrayBuffer().then((data) => {
      if (stopped) return;
      task = getDocument({ data, ...ASSETS });
      task.promise.then(setPdf, () => !stopped && setFailed(true));
    });
    return () => {
      stopped = true;
      void task?.destroy();
    };
  }, [file]);

  useEffect(() => {
    const resize = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    if (box.current) resize.observe(box.current);
    return () => resize.disconnect();
  }, []);

  return (
    <div ref={box} className="space-y-3">
      {failed ? (
        <PageState error={new Error("This PDF could not be shown. It may be damaged or need a password.")} />
      ) : !pdf || !width ? (
        <PageState />
      ) : (
        Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} number={i + 1} width={width} />)
      )}
    </div>
  );
};

export default PdfView;
