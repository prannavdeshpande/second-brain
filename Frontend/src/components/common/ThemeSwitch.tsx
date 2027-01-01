import React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One press between light and dark. */
export const ThemeSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const { resolvedTheme, setTheme } = useTheme();
  const next = resolvedTheme === "light" ? "dark" : "light";
  const label = `Change to the ${next} theme`;
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} className={className} onClick={() => setTheme(next)}>
      {next === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
};

const CHOICES = [["light", "Light"], ["dark", "Dark"], ["system", "Same as this device"]];

/** All three choices, for Settings. */
export const ThemeChoice: React.FC = () => {
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
      {CHOICES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => setTheme(value)}
          className={cn(
            "h-10 rounded border px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
            theme === value ? "border-foreground bg-hover font-medium" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
};
