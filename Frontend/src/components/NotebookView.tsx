import React from "react";
import { Markdown } from "@/components/common/Markdown";
import { safeHttpUrl } from "@/lib/format";
import type { PublicNotebook } from "@/types/api";

/** A notebook as its readers see it. */
export const NotebookView: React.FC<{ notebook: PublicNotebook }> = ({ notebook }) => (
  <article className="space-y-8">
    <header className="space-y-3">
      <h1 className="break-words text-4xl font-semibold">{notebook.title}</h1>
      <p className="text-sm text-muted-foreground">
        By {notebook.author}, {new Date(notebook.updatedAt).toLocaleDateString(undefined, { dateStyle: "long" })}
      </p>
      {notebook.intro && <p className="max-w-prose whitespace-pre-wrap text-lg">{notebook.intro}</p>}
    </header>
    {notebook.draft.trim() && <div className="max-w-prose break-words"><Markdown text={notebook.draft} /></div>}
    {notebook.items.length > 0 && (
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold">Notes and sources</h2>
        {notebook.items.map((item, index) => {
          const url = item.url && safeHttpUrl(item.url);
          return (
            <div key={index} className="surface-card space-y-3 p-5">
              <h3 className="break-words text-lg font-semibold">
                {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{item.title}</a> : item.title}
              </h3>
              {item.summary && <p className="max-w-prose whitespace-pre-wrap break-words">{item.summary}</p>}
              {item.highlights.length > 0 && (
                <ul className="max-w-prose list-disc space-y-1.5 pl-5 marker:text-primary">
                  {item.highlights.map((quote, i) => <li key={i} className="whitespace-pre-wrap break-words">{quote}</li>)}
                </ul>
              )}
              {item.text && (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Read the whole note</summary>
                  <div className="mt-3 max-w-prose break-words"><Markdown text={item.text} /></div>
                </details>
              )}
            </div>
          );
        })}
      </section>
    )}
  </article>
);
