import React from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import App from "./App";

export { APP_NAME, PRIVATE_TITLES, PUBLIC_PAGES } from "@/lib/site";

/** One public page as HTML. Used by scripts/prerender.mjs when the site is built, never in the browser. */
export const render = (path: string) =>
  renderToString(
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <App Router={({ children }: { children: React.ReactNode }) => <StaticRouter location={path}>{children}</StaticRouter>} />
    </ThemeProvider>,
  );
