import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AiText } from "@/components/AiText";
import { Button } from "@/components/ui/button";
import { contentApi } from "@/lib/api";
import type { ContentItem } from "@/types/api";

/** The AI's summary of one of the person's own items. */
export const AiSummary: React.FC<{ item: ContentItem }> = ({ item }) => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  // Shown at once; the list behind this panel refreshes by itself. Keyed by item in the parent.
  const [fresh, setFresh] = useState<string | null>(null);
  const summary = fresh ?? item.aiSummary;

  const write = async () => {
    setBusy(true);
    try {
      setFresh((await contentApi.summarize(item._id)).data.aiSummary);
      void queryClient.invalidateQueries({ queryKey: ["content"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not write a summary.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-muted-foreground">AI summary</h4>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void write()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {summary ? "Write again" : "Write a summary"}
        </Button>
      </div>
      {item.isPartial && (
        <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
          This site shared only a title and short description, so answers about it will be limited. If you need the
          full content, save it as a file and upload that.
        </p>
      )}
      {summary && <AiText>{summary}</AiText>}
    </section>
  );
};
