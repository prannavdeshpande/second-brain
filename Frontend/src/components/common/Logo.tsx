import React from "react";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  compact?: boolean;
  showWordmark?: boolean;
}

export const Logo: React.FC<LogoProps> = ({
  className,
  compact = false,
  showWordmark = true,
}) => {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        className={cn(
          "relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-primary shadow-glow",
          compact ? "h-8 w-8" : "h-9 w-9",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn("text-white", compact ? "h-4.5 w-4.5" : "h-5 w-5")}
          aria-hidden="true"
        >
          <circle cx="7" cy="7" r="2.2" fill="currentColor" opacity="0.95" />
          <circle cx="17" cy="7" r="2.2" fill="currentColor" opacity="0.95" />
          <circle cx="12" cy="12.5" r="2.5" fill="currentColor" />
          <circle cx="7.5" cy="18" r="2" fill="currentColor" opacity="0.88" />
          <circle cx="16.5" cy="18" r="2" fill="currentColor" opacity="0.88" />
          <path
            d="M8.7 8.4L10.4 10.6M15.3 8.4L13.6 10.6M10.4 14.4L8.8 16.4M13.6 14.4L15.2 16.4M9.2 7H14.8"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.8"
          />
        </svg>
      </div>
      {showWordmark && (
        <span className="text-lg font-bold tracking-tight text-foreground">
          Second <span className="text-gradient">Brain</span>
        </span>
      )}
    </div>
  );
};
