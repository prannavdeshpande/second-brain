import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** What a page shows while its data loads, or when loading failed. */
export const PageState: React.FC<{ error?: unknown; onRetry?: () => void }> = ({ error, onRetry }) =>
  error ? (
    <div role="alert" className="surface-card flex flex-col items-start gap-3 p-5">
      <p>{error instanceof Error ? error.message : "This could not be loaded."}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  ) : (
    <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading...
    </p>
  );
