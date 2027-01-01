import React from "react";
import { Link } from "react-router-dom";
import { useTheme } from "next-themes";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";

const Start: React.FC<{ note?: boolean }> = ({ note }) => {
  const { isAuthenticated } = useAuth();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <Button size="lg" className="text-base" asChild>
        <Link to={isAuthenticated ? "/dashboard" : "/signup"}>{isAuthenticated ? "Open your library" : "Start free"}</Link>
      </Button>
      {note && !isAuthenticated && <p className="text-muted-foreground">Your first 50 items are free.</p>}
    </div>
  );
};

/** The real app with sample notes, in the theme the visitor is looking at. */
const AppPicture: React.FC = () => {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";
  return (
    <picture>
      <source media="(max-width: 639px)" srcSet={`/landing/phone-${theme}.webp`} width={824} height={1480} />
      <img
        src={`/landing/library-${theme}.webp`}
        width={2400}
        height={1500}
        alt="The library: a photo of a whiteboard, a recipe card, a report, links, and notes with highlighted sentences."
        className="mx-auto w-full max-w-sm rounded-xl border border-border sm:max-w-none"
      />
    </picture>
  );
};

const Source: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => (
  <li className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
    <span className="font-medium text-primary">{n}</span> {children}
  </li>
);
const Cite: React.FC<{ n: number }> = ({ n }) => (
  <span className="mx-0.5 rounded-sm border border-border bg-card px-1.5 py-0.5 text-xs font-medium text-primary">{n}</span>
);

const SAVED = [
  ["Links", "Web pages, YouTube videos, shared ChatGPT chats"],
  ["Files", "PDF, Word, PowerPoint, Excel, ebooks, emails"],
  ["Pictures and sound", "Photos, scans, voice notes, recordings"],
  ["Your own words", "Notes, written here or brought along as Markdown"],
];

const QUESTIONS = [
  ["Who can see what I save?", "Only you, until you share an item or a notebook yourself."],
  ["Does AI read it?", "Yes. The text of what you save is sent to Google's Gemini, which makes it searchable, writes summaries and answers your questions."],
  ["Can it be wrong?", "Yes, like any AI. That is why answers show their sources, and why anything that isn't from your notes is kept apart."],
  ["Can I take everything with me?", "You can export your notes' details, highlights, summaries, notebooks and chats at any time, and download each file you uploaded."],
];

const Landing: React.FC = () => (
  <div className="min-h-screen">
    <PublicHeader />
    <main>
      <section className={`${WRAP} space-y-8 pb-14 pt-14 sm:pb-20 sm:pt-24`}>
        <h1 className="text-[2.75rem] leading-[1.18] sm:text-[4.25rem] lg:text-[5rem]">
          <span className="block">Save anything.</span>
          <span className="marker">Find it when you need it.</span>
        </h1>
        <p className="max-w-[54ch] text-lg text-muted-foreground sm:text-xl sm:leading-8">
          An article, a video, a photo of a whiteboard. Second Brain reads it for you, so later you can search it,
          ask about it, and use it in your own work.
        </p>
        <Start note />
      </section>

      <div className={WRAP}><AppPicture /></div>

      <section className={`${WRAP} grid items-center gap-10 py-20 sm:py-32 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16`}>
        <img
          src="/landing/whiteboard.webp"
          width={1200}
          height={857}
          loading="lazy"
          alt="A photo of a whiteboard with a launch plan in four steps, names beside them, and things that are not for now."
          className="w-full rounded-xl"
        />
        <div className="space-y-6">
          <h2 className="text-3xl sm:text-quote">Take the photo. Ask later.</h2>
          <p className="ml-auto w-fit rounded-2xl bg-hover px-4 py-2.5 text-lg">What do we have to do before March 14?</p>
          <div className="space-y-3 text-lg">
            <p>Three things come before you open sign-ups<Cite n={1} />:</p>
            <ol className="list-decimal space-y-1 pl-6 marker:text-subtle-foreground">
              <li>Invite 20 people, which is Mira’s job</li>
              <li>Watch 5 of them use it, with Jon taking notes</li>
              <li>Fix the first minute, together<Cite n={2} /></li>
            </ol>
          </div>
          <ul className="flex flex-wrap gap-2">
            <Source n={1}>Whiteboard, launch plan</Source>
            <Source n={2}>Why people leave in the first week</Source>
          </ul>
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className={`${WRAP} space-y-10 py-20 sm:py-28`}>
          <h2 className="text-3xl sm:text-quote">Keep the sentence, not the whole report.</h2>
          <p className="max-w-[46ch] font-headline text-2xl leading-relaxed text-subtle-foreground sm:text-[1.75rem] sm:leading-[1.6]">
            Almost nobody left because something was missing. <strong className="font-semibold text-foreground">They left because </strong>
            <mark className="marker">the first session ended before anything useful had happened.</mark>{" "}
            Nine of the twelve could not say what the product was for after using it once.
          </p>
          <p className="max-w-[60ch] text-lg text-muted-foreground">
            Mark what matters while you read. Your highlights come back on your home page over time, and you can put
            them into a notebook when you have something to write.
          </p>
        </div>
      </section>

      <section className={`${WRAP} grid gap-16 py-20 sm:py-28 lg:grid-cols-2`}>
        <div>
          <h2 className="mb-6 text-2xl">What you can save</h2>
          <dl className="divide-y divide-border border-y border-border text-lg">
            {SAVED.map(([name, what]) => (
              <div key={name} className="py-4">
                <dt className="font-medium">{name}</dt>
                <dd className="text-muted-foreground">{what}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className="mb-6 text-2xl">Before you trust it</h2>
          <dl className="divide-y divide-border border-y border-border text-lg">
            {QUESTIONS.map(([question, answer]) => (
              <div key={question} className="py-4">
                <dt className="font-medium">{question}</dt>
                <dd className="text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={`${WRAP} space-y-7 pb-24 sm:pb-32`}>
        <h2 className="max-w-[20ch] text-3xl sm:text-[2.75rem] sm:leading-[1.15]">Start with one thing you don’t want to lose.</h2>
        <Start />
      </section>
    </main>
    <footer className="border-t border-border">
      <div className={`${WRAP} flex flex-wrap items-center justify-between gap-4 py-6 text-sm text-muted-foreground`}>
        <span>Second Brain</span>
        <nav aria-label="Footer" className="flex">
          {[["/pricing", "Pricing"], ["/login", "Sign in"], ["/signup", "Create an account"]].map(([to, label]) => (
            <Link key={to} to={to} className="rounded px-3 py-2 hover:text-foreground">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  </div>
);

export default Landing;
