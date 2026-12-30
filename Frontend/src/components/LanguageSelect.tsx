import React from "react";
import { LANGUAGES } from "@/lib/languages";
import { cn } from "@/lib/utils";

interface LanguageSelectProps {
  id: string;
  value: string;
  onChange: (code: string) => void;
  /** What an empty choice means. */
  automatic: string;
  disabled?: boolean;
  className?: string;
}

/** A native select, so that phones show their own searchable list. */
export const LanguageSelect: React.FC<LanguageSelectProps> = ({ id, value, onChange, automatic, disabled, className }) => (
  <select
    id={id}
    value={value}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value)}
    className={cn("h-10 max-w-full rounded-md border border-input bg-background px-3 text-sm text-foreground", className)}
  >
    <option value="">{automatic}</option>
    {LANGUAGES.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
    {value && !LANGUAGES.some((l) => l.code === value) && <option value={value}>{value}</option>}
  </select>
);
