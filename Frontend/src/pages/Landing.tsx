import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  FileUp,
  FolderKanban,
  Network,
  ShieldCheck,
  Sparkles,
  Youtube,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Logo } from "@/components/common/Logo";
import { useAuth } from "@/contexts/AuthContext";

const FEATURES = [
  {
    icon: Sparkles,
    title: "Grounded AI Answers",
    description:
      "Ask natural-language questions and receive synthesized answers linked directly to inline source citations from your own library.",
    accent: "text-primary bg-primary/12 border-primary/25",
  },
  {
    icon: FileUp,
    title: "Multi-Format Ingestion",
    description:
      "Upload PDFs, DOCX, Markdown, images, audio, and video up to 50 MB, or import URLs from YouTube, X, Instagram, and the web.",
    accent: "text-cyan-400 bg-cyan-500/12 border-cyan-500/25",
  },
  {
    icon: FolderKanban,
    title: "Folders, Tags & Filters",
    description:
      "Organize items into folders, star favorites, apply tags, and filter instantly across personal, shared, and public views.",
    accent: "text-violet-400 bg-violet-500/12 border-violet-500/25",
  },
  {
    icon: Network,
    title: "Interactive Knowledge Graph",
    description:
      "Explore how your saved documents connect across folders and tags with smooth zoom, pan, drag, and an accessible index fallback.",
    accent: "text-emerald-400 bg-emerald-500/12 border-emerald-500/25",
  },
  {
    icon: Youtube,
    title: "Async Processing Pipeline",
    description:
      "Uploads return immediately while background workers extract, chunk, and index content—with live status badges, cancel, and retry.",
    accent: "text-rose-400 bg-rose-500/12 border-rose-500/25",
  },
  {
    icon: ShieldCheck,
    title: "Secure Account Control",
    description:
      "Email/password or Google & GitHub OAuth, session revocation across devices, JSON data export, and Stripe-managed billing.",
    accent: "text-amber-400 bg-amber-500/12 border-amber-500/25",
  },
];

const Landing: React.FC = () => {
  const { isAuthenticated } = useAuth();

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background bg-gradient-mesh text-foreground">
      {/* Subtle decorative orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]"
      />

      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/65 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <Link to="/pricing" className="transition-colors hover:text-foreground">Pricing</Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link to="/dashboard">
                <Button variant="hero" size="sm">
                  Open Dashboard <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">Sign in</Button>
                </Link>
                <Link to="/signup">
                  <Button variant="hero" size="sm">
                    Get Started <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mx-auto max-w-4xl"
          >
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              AI-Powered Personal Knowledge Engine
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl lg:text-7xl">
              Capture everything.
              <br />
              <span className="text-gradient">Query with citations.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Save documents, web pages, YouTube videos, posts, and Markdown notes in one dark-first workspace—automatically indexed for semantic search and grounded AI answers.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Link to={isAuthenticated ? "/dashboard" : "/signup"}>
                <Button variant="hero" size="lg">
                  {isAuthenticated ? "Go to Command Center" : "Start Free (50 items)"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="glass" size="lg">
                  View Pricing
                </Button>
              </Link>
            </div>
          </motion.div>

          {/* Product Architecture Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.12 }}
            className="mx-auto mt-16 max-w-5xl rounded-2xl border border-border/80 bg-card/85 p-3 shadow-large backdrop-blur-xl sm:p-4"
          >
            <div className="mb-3 flex items-center justify-between px-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono text-muted-foreground">
                Illustrative workspace preview
              </Badge>
            </div>

            <div className="grid gap-3 rounded-xl border border-border/70 bg-background/80 p-4 text-left md:grid-cols-3 sm:p-5">
              <div className="space-y-2.5 md:col-span-2">
                <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/8 px-3 py-2 text-xs text-primary">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-medium">How does retrieval-augmented generation reduce hallucinations?</span>
                </div>
                <div className="rounded-xl border border-border/80 bg-card p-4 text-xs leading-relaxed text-muted-foreground">
                  <p>
                    Answers are synthesized strictly from top-ranked excerpts in your own indexed library, attaching inline citation markers{" "}
                    <span className="inline-flex rounded border border-primary/40 bg-primary/15 px-1 font-mono text-[10px] text-primary">1</span>{" "}
                    and{" "}
                    <span className="inline-flex rounded border border-primary/40 bg-primary/15 px-1 font-mono text-[10px] text-primary">2</span>{" "}
                    that link back to the original document and page.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <BookOpen className="h-3 w-3 text-primary" /> Sources
                </p>
                {[
                  { idx: 1, title: "RAG Survey.pdf", meta: "Page 4 · Semantic Match" },
                  { idx: 2, title: "Architecture Notes.md", meta: "Markdown · Indexed" },
                ].map((s) => (
                  <div key={s.idx} className="rounded-lg border border-border/80 bg-secondary/40 p-2.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded border border-primary/35 bg-primary/15 font-mono text-[10px] font-semibold text-primary">
                        {s.idx}
                      </span>
                      <span className="truncate text-xs font-medium text-foreground">{s.title}</span>
                    </div>
                    <p className="mt-1 pl-7 text-[10px] text-muted-foreground">{s.meta}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        {/* Features Grid */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mb-12 text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Built for serious knowledge work
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
              Everything you need to capture, organize, connect, and retrieve your ideas without losing provenance.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, idx) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.3, delay: idx * 0.05 }}
                className="surface-card surface-card-hover p-6"
              >
                <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl border ${feature.accent}`}>
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="mb-2 text-base font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-card p-10 text-center sm:p-14">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/15 blur-3xl"
            />
            <div className="relative">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Ready to build your Second Brain?
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm text-muted-foreground sm:text-base">
                Start free with up to 50 indexed items. Upgrade anytime via Stripe for unlimited capacity.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link to="/signup">
                  <Button variant="hero" size="lg">
                    Create Free Account <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/login">
                  <Button variant="outline" size="lg">Sign In</Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/70 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <Logo compact />
          <div className="flex items-center gap-5">
            <Link to="/pricing" className="hover:text-foreground">Pricing</Link>
            <Link to="/login" className="hover:text-foreground">Sign in</Link>
            <Link to="/signup" className="hover:text-foreground">Sign up</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
