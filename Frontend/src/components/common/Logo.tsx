import React from "react";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  compact?: boolean;
  showWordmark?: boolean;
}

/**
 * Official Stitch Brand Mark: 3-node knowledge branch inside a cobalt (#1A73E8) rounded square,
 * paired with Fraunces headline wordmark.
 */
export const Logo: React.FC<LogoProps> = ({
  className,
  compact = false,
  showWordmark = true,
}) => {
  return (
    <div className={cn("inline-flex items-center gap-2 select-none", className)}>
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded bg-primary-container text-primary-on-container",
          compact ? "h-8 w-8" : "h-8 w-8",
        )}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="6" r="2.2" fill="currentColor" />
          <circle cx="6.5" cy="15.5" r="2.2" fill="currentColor" />
          <circle cx="17.5" cy="15.5" r="2.2" fill="currentColor" />
          <path
            d="M12 8.2V12M12 12L8.2 14.3M12 12L15.8 14.3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {showWordmark && (
        <span className="font-headline text-[18px] font-semibold leading-6 tracking-[-0.15px] text-foreground whitespace-nowrap">
          Second Brain
        </span>
      )}
    </div>
  );
};
