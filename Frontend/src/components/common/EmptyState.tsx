import React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

/** Says why there is nothing here, and what to do about it. */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action, className }) => (
  <div className={cn("flex max-w-prose flex-col items-start gap-2 py-12", className)}>
    <h2 className="text-2xl">{title}</h2>
    <p className="mb-3 text-muted-foreground">{description}</p>
    {action}
  </div>
);
