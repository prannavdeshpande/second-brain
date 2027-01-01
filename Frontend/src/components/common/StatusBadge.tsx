import React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import type { ContentStatus } from "@/types/api";
import { cn } from "@/lib/utils";

const LABELS: Record<ContentStatus, string> = {
  queued: "Waiting to be read",
  processing: "Reading",
  ready: "Ready",
  failed: "Could not be read",
  cancelling: "Stopping",
  cancelled: "Stopped",
  deleting: "Deleting",
};
const STAGES: Record<string, string> = {
  reading: "Reading",
  indexing: "Making it searchable",
  summarizing: "Writing a summary",
};
const BUSY = new Set<ContentStatus>(["queued", "processing", "cancelling", "deleting"]);

interface StatusBadgeProps {
  status?: ContentStatus;
  stage?: string;
  error?: string;
  className?: string;
}

/** What is happening to an item, in words. */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, stage, error, className }) => {
  if (!status) return null;
  const label = status === "queued" && error ? "Trying again soon" : (status === "processing" && stage && STAGES[stage]) || LABELS[status];
  return (
    <span title={error} className={cn("inline-flex max-w-full items-center gap-1.5 text-sm text-muted-foreground", status === "failed" && "text-destructive", className)}>
      {BUSY.has(status) && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />}
      {status === "failed" && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
      <span className="truncate">{label}</span>
    </span>
  );
};
