import React from "react";
import { Link } from "react-router-dom";
import { APP_NAME } from "@/lib/site";

const LINKS = [["/pricing", "Pricing"], ["/faq", "Questions"], ["/docs", "Guide"], ["/login", "Sign in"], ["/signup", "Create an account"]];

/** The bottom of every page that can be seen without signing in. */
export const PublicFooter: React.FC = () => (
  <footer className="border-t border-border">
    <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm text-muted-foreground sm:px-8">
      <span>{APP_NAME}</span>
      <nav aria-label="Footer" className="-mx-3 flex flex-wrap">
        {LINKS.map(([to, label]) => (
          <Link key={to} to={to} className="rounded px-3 py-2 hover:text-foreground">{label}</Link>
        ))}
      </nav>
    </div>
  </footer>
);
