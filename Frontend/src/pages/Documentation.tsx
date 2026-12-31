import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  FileUp,
  FolderKanban,
  Keyboard,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ALLOWED_EXTENSIONS, MAX_FILE_SIZE_BYTES, formatBytes } from "@/lib/format";

const SECTIONS = [
  {
    id: "ingestion",
    title: "Adding & Indexing Content",
    icon: FileUp,
    items: [
      {
        heading: "Supported file formats",
        body: `Upload files up to ${formatBytes(MAX_FILE_SIZE_BYTES)} each: ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`,
      },
      {
        heading: "URLs & social imports",
        body: "Paste http:// or https:// URLs including web articles, YouTube videos, X/Twitter posts, and Instagram links.",
      },
      {
        heading: "Markdown notes",
        body: "Use the Write Note tab to compose Markdown notes saved directly as indexed .md files inside your library.",
      },
      {
        heading: "Background processing statuses",
        body: "Items move from queued → processing → ready. Failed or cancelled items can be retried when eligible, and queued items can be cancelled.",
      },
    ],
  },
  {
    id: "ask-ai",
    title: "Ask My Brain",
    icon: Sparkles,
    items: [
      {
        heading: "Where answers come from",
        body: "Answers use what you saved, and numbers show which item a statement comes from. If your notes lack something, AI can add general knowledge, always in its own marked box. Turn on “Only use my notes” to leave that out.",
      },
      {
        heading: "Saving an answer",
        body: "Choose “Save as note” under any answer to keep it, with its sources, in your library.",
      },
      {
        heading: "Chats",
        body: "Every conversation is saved, and you can continue, rename or delete it later. Follow-up questions know what was said before in the same chat.",
      },
    ],
  },
  {
    id: "organization",
    title: "Folders, Tags & Sharing",
    icon: FolderKanban,
    items: [
      {
        heading: "Folders",
        body: "Create, rename, and delete folders from the sidebar or dashboard. Deleting a folder safely moves its items back to the top level.",
      },
      {
        heading: "Tags & Favorites",
        body: "Tag items with comma-separated keywords to filter your library and connect nodes in the Knowledge Graph. Star items to pin them as favorites.",
      },
      {
        heading: "Sharing & Public visibility",
        body: "Share individual items with existing users by email, or toggle Public to surface ready items inside the Public tab.",
      },
    ],
  },
  {
    id: "graph",
    title: "Knowledge Graph",
    icon: Network,
    items: [
      {
        heading: "Real structural connections",
        body: "Nodes represent your saved documents, folders, and tags. Edges link documents to their real folder and assigned tags—no synthetic links are generated.",
      },
      {
        heading: "Accessible fallback",
        body: "Switch to the Index view anytime (auto-enabled when prefers-reduced-motion is set) for a keyboard-navigable list.",
      },
    ],
  },
  {
    id: "security",
    title: "Account, Billing & Data",
    icon: ShieldCheck,
    items: [
      {
        heading: "Authentication",
        body: "Supports email/password plus Google and GitHub OAuth. Changing your password or clicking Sign out everywhere invalidates all older tokens.",
      },
      {
        heading: "Data export & deletion",
        body: "Export metadata (user, folders, contents, activity) as JSON from Settings. Account deletion is permanent and cancels any active Stripe subscription.",
      },
    ],
  },
];

const SHORTCUTS = [
  { keys: "⌘K / Ctrl K", action: "Open global command palette" },
  { keys: "Enter", action: "Submit question in Ask My Brain" },
  { keys: "Shift + Enter", action: "Insert newline in Ask My Brain prompt" },
  { keys: "Esc", action: "Close open dialogs, drawers, or palette" },
];

const Documentation: React.FC = () => {
  return (
    <div className="flex flex-col gap-6 pb-10">
      {/* Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-medium text-primary">
            <BookOpen className="h-3.5 w-3.5" />
            Platform Guide
          </div>
          <h1 className="font-headline text-[28px] font-semibold leading-[34px] tracking-[-0.4px] text-foreground">
            Documentation
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            How Second Brain ingests, indexes, organizes, and queries your personal knowledge base.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/upload">
            <Button variant="outline" size="sm">
              <FileUp className="h-4 w-4" /> Upload Source
            </Button>
          </Link>
          <Link to="/ask">
            <Button variant="hero" size="sm">
              Ask My Brain <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Main Layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Table of contents */}
        <aside className="rounded-lg border border-border bg-surface-low p-4 lg:sticky lg:top-20 lg:col-span-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Contents
          </p>
          <nav className="flex flex-col gap-1" aria-label="Documentation sections">
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
              >
                <s.icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{s.title}</span>
              </a>
            ))}
            <a
              href="#shortcuts"
              className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
            >
              <Keyboard className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>Keyboard Shortcuts</span>
            </a>
          </nav>
        </aside>

        {/* Docs body */}
        <div className="flex flex-col gap-5 lg:col-span-9">
          {SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-20 overflow-hidden rounded-lg border border-border bg-surface-low"
            >
              <header className="flex items-center gap-2.5 border-b border-border px-5 py-4">
                <span className="flex h-8 w-8 items-center justify-center rounded bg-surface-high text-primary">
                  <section.icon className="h-4 w-4" />
                </span>
                <h2 className="font-headline text-lg font-semibold text-foreground">
                  {section.title}
                </h2>
              </header>
              <div className="divide-y divide-border">
                {section.items.map((item) => (
                  <div key={item.heading} className="px-5 py-4">
                    <h3 className="text-sm font-semibold text-foreground">{item.heading}</h3>
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {/* Shortcuts */}
          <section
            id="shortcuts"
            className="scroll-mt-20 overflow-hidden rounded-lg border border-border bg-surface-low"
          >
            <header className="flex items-center gap-2.5 border-b border-border px-5 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded bg-surface-high text-primary">
                <Keyboard className="h-4 w-4" />
              </span>
              <h2 className="font-headline text-lg font-semibold text-foreground">
                Keyboard Shortcuts
              </h2>
            </header>
            <div className="divide-y divide-border">
              {SHORTCUTS.map((sc) => (
                <div key={sc.keys} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <span className="text-sm text-muted-foreground">{sc.action}</span>
                  <Badge variant="secondary" className="font-mono text-xs">
                    {sc.keys}
                  </Badge>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Documentation;
