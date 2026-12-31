import React, { useState } from "react";
import { Link } from "react-router-dom";
import { BookmarkPlus, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { AiText } from "@/components/AiText";
import { ContentTypeIcon } from "@/components/common/ContentTypeIcon";
import { Button } from "@/components/ui/button";
import { contentApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/types/api";

const GENERAL = "General knowledge, not from your notes";

const asMarkdown = ({ answer, general, sources }: ChatMessage) =>
  [
    answer,
    general && (answer ? `**${GENERAL}**\n\n${general}` : general),
    sources.length > 0 && `## Sources\n${sources.map((s) => `- [${s.index}] ${s.title}${s.page ? ` (p. ${s.page})` : ""}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");

/** An answer. What comes from the person's notes and what AI added are never mixed. */
export const ChatAnswer: React.FC<{ message: ChatMessage }> = ({ message }) => {
  const { question, answer, general, sources } = message;
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const known = new Set(sources.map((s) => s.index));
  const shown = sources.find((s) => s.index === picked);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asMarkdown(message));
      toast.success("Answer copied");
    } catch {
      toast.error("Could not copy the answer.");
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const form = new FormData();
      form.append("file", new File([`# ${question}\n\n${asMarkdown(message)}\n`], "answer.md", { type: "text/markdown" }));
      form.append("title", question.replace(/\s+/g, " ").slice(0, 200));
      form.append("tags", "ai-answer");
      await contentApi.uploadFile(form);
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      void queryClient.invalidateQueries({ queryKey: ["user-stats"] });
      toast.success("Saved to your library");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the answer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="space-y-3">
      {answer && (
        <AiText
          className="max-w-prose text-base"
          citation={(index) => known.has(index) ? (
            <button
              type="button"
              aria-label={`Source ${index}`}
              aria-pressed={picked === index}
              onClick={() => setPicked(picked === index ? null : index)}
              className={cn(
                "mx-0.5 rounded-sm px-1.5 py-0.5 text-xs font-medium",
                picked === index ? "bg-primary-container text-primary-on-container" : "bg-surface-high text-primary hover:opacity-80",
              )}
            >
              {index}
            </button>
          ) : null}
        >
          {answer}
        </AiText>
      )}
      {general && (
        <section aria-label={GENERAL} className="max-w-prose space-y-2 rounded-lg border border-dashed border-border-strong p-4">
          <p className="text-xs font-medium text-muted-foreground">{GENERAL}</p>
          <AiText className="text-base">{general}</AiText>
        </section>
      )}
      {sources.length > 0 && (
        <ul aria-label="Sources" className="flex flex-wrap gap-2">
          {sources.map((s) => (
            <li key={s.index} className="max-w-full">
              <button
                type="button"
                aria-pressed={picked === s.index}
                onClick={() => setPicked(picked === s.index ? null : s.index)}
                className={cn(
                  "flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs",
                  picked === s.index ? "border-primary text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="font-medium text-primary">{s.index}</span>
                <ContentTypeIcon contentType={s.contentType} className="h-3 w-3" />
                <span dir="auto" className="truncate">{s.title}{s.page ? `, page ${s.page}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown && (
        <blockquote className="max-w-prose space-y-2 rounded-lg border border-border bg-surface-low p-4 text-sm">
          <p dir="auto" className="text-muted-foreground">“{shown.snippet}{shown.snippet.length >= 300 && "…"}”</p>
          <Link to={`/view/${shown.contentId}`} className="font-medium text-primary underline underline-offset-2">Open this item</Link>
        </blockquote>
      )}
      <div className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => void copy()}><Copy className="h-3.5 w-3.5" /> Copy</Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save()}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookmarkPlus className="h-3.5 w-3.5" />} Save as note
        </Button>
      </div>
    </article>
  );
};
