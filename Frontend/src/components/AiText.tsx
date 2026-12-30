import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

interface AiTextProps {
  children: string;
  /** Draws the button for a citation such as [1]. Return null to leave the text as it is. */
  citation?: (index: number) => React.ReactNode;
  className?: string;
}

const CITE = "#cite-";

/** Text written by AI, which uses Markdown for bold, lists and tables. */
export const AiText: React.FC<AiTextProps> = ({ children, citation, className }) => (
  <div
    dir="auto"
    className={cn(
      "space-y-3 break-words text-sm leading-relaxed text-foreground",
      "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:space-y-1 [&_ol]:space-y-1 [&_ul]:ps-5 [&_ol]:ps-5",
      "[&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-semibold",
      "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]",
      "[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3",
      "[&_blockquote]:border-s-2 [&_blockquote]:border-border [&_blockquote]:ps-3",
      "[&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_th]:border [&_td]:border-border [&_th]:border-border",
      "[&_td]:px-2 [&_td]:py-1 [&_th]:px-2 [&_th]:py-1 [&_th]:text-start",
      className,
    )}
  >
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      // A saved page could trick the AI into writing an image whose address carries your notes to a stranger.
      disallowedElements={["img"]}
      components={{
        a: ({ href, children: label }) => {
          if (href?.startsWith(CITE)) return <>{citation?.(Number(href.slice(CITE.length))) ?? label}</>;
          return (
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
              {label}
            </a>
          );
        },
      }}
    >
      {citation ? children.replace(/\[(\d+)\](?!\()/g, `[\\[$1\\]](${CITE}$1)`) : children}
    </ReactMarkdown>
  </div>
);
