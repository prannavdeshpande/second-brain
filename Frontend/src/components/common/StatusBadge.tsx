import React from "react";
import { AlertCircle, Ban, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ContentStatus } from "@/types/api";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status?: ContentStatus;
  error?: string;
  className?: string;
}

const STATUS_META: Record<
  ContentStatus,
  { label: string; className: string; spin?: boolean }
> = {
  queued: {
    label: "Queued",
    className: "bg-amber-500/12 text-amber-300 border-amber-500/30",
    spin: true,
  },
  processing: {
    label: "Indexing",
    className: "bg-primary/15 text-primary border-primary/35",
    spin: true,
  },
  ready: {
    label: "Ready",
    className: "bg-emerald-500/12 text-emerald-400 border-emerald-500/30",
  },
  failed: {
    label: "Failed",
    className: "bg-destructive/15 text-destructive border-destructive/35",
  },
  cancelling: {
    label: "Cancelling",
    className: "bg-amber-500/12 text-amber-300 border-amber-500/30",
    spin: true,
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-secondary text-muted-foreground border-border",
  },
  deleting: {
    label: "Deleting",
    className: "bg-destructive/10 text-destructive border-destructive/25",
    spin: true,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, error, className }) => {
  if (!status) return null;
  const meta = STATUS_META[status];
  if (!meta) return null;

  const badge = (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
        meta.className,
        className,
      )}
    >
      {meta.spin ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : status === "ready" ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : status === "failed" ? (
        <AlertCircle className="h-3 w-3" />
      ) : status === "cancelled" ? (
        <Ban className="h-3 w-3" />
      ) : (
        <Clock className="h-3 w-3" />
      )}
      {status === "queued" && error ? "Retrying" : meta.label}
    </span>
  );

  if (error) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs">
          <p>{error}</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return badge;
};
