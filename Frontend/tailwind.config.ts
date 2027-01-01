import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const color = (name: string) => `hsl(var(--${name}))`;

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        headline: ['"Familjen Grotesk Variable"', "system-ui", "sans-serif"],
        sans: ['"Atkinson Hyperlegible Next Variable"', "system-ui", "sans-serif"],
        mono: ['"Atkinson Hyperlegible Mono Variable"', "ui-monospace", "monospace"],
      },
      // Nothing smaller than 12 pixels.
      fontSize: {
        xs: ["0.75rem", "1.125rem"],
        sm: ["0.8125rem", "1.25rem"],
        base: ["0.9375rem", "1.4375rem"],
        lg: ["1.0625rem", "1.75rem"],
        xl: ["1.1875rem", "1.625rem"],
        "2xl": ["1.5rem", "1.875rem"],
        "3xl": ["1.75rem", "2.125rem"],
        quote: ["1.9375rem", "2.5rem"],
      },
      colors: {
        background: color("background"),
        foreground: color("foreground"),
        card: { DEFAULT: color("card"), foreground: color("card-foreground") },
        popover: { DEFAULT: color("popover"), foreground: color("popover-foreground") },
        hover: color("hover"),
        muted: { DEFAULT: color("muted"), foreground: color("muted-foreground") },
        "subtle-foreground": color("subtle-foreground"),
        border: color("border"),
        "border-strong": color("border-strong"),
        input: color("input"),
        ring: color("ring"),
        button: { DEFAULT: color("button"), foreground: color("button-foreground") },
        primary: { DEFAULT: color("primary"), subtle: color("primary-subtle") },
        highlight: { DEFAULT: color("highlight"), foreground: color("highlight-foreground") },
        success: color("success"),
        warning: color("warning"),
        destructive: color("destructive"),
      },
      borderRadius: { sm: "4px", DEFAULT: "7px", md: "7px", lg: "10px", xl: "14px" },
      boxShadow: { overlay: "var(--shadow-overlay)" },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
