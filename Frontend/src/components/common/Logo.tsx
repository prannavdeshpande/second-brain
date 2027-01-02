import React from "react";
import { APP_NAME } from "@/lib/site";

/** The mark and the name. */
export const Logo: React.FC = () => (
  <span className="inline-flex select-none items-center gap-2">
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-button text-button-foreground">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="6" r="2.2" fill="currentColor" />
        <circle cx="6.5" cy="15.5" r="2.2" fill="currentColor" />
        <circle cx="17.5" cy="15.5" r="2.2" fill="currentColor" />
        <path d="M12 8.2V12M12 12L8.2 14.3M12 12L15.8 14.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
    <span className="whitespace-nowrap font-headline text-lg font-semibold">{APP_NAME}</span>
  </span>
);
