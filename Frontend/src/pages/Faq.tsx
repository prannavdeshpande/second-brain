import React from "react";
import { Link } from "react-router-dom";

const QUESTIONS: Array<{ q: string; a: React.ReactNode }> = [
  { q: "What is this app for?", a: "It keeps the things you read, watch and write in one place, and helps you turn them into something of your own. It follows four steps: capture, organize, distill, express." },
  { q: "Where do I start?", a: <>Save three things you liked recently: a link, a file, or a short note. Then open <Link to="/review" className="text-primary underline">Weekly review</Link> and put each one in a folder.</> },
  { q: "What can I save?", a: "Links to web pages, YouTube, X and Instagram, and ChatGPT chats: use Share in ChatGPT and save that link. PDF, Word, PowerPoint and Excel files, ebooks and emails. Notes, images, audio and video. A file can be up to 50 MB. Some websites share only a title and a short description; the item then says so." },
  { q: "What is the difference between a project, an area and a resource?", a: "A project has a goal and an end. An area is something you look after for a long time, like health or money. A resource is a topic you may want again. If you aren't sure, ask: is this for something I'm working on now? Then it's a project." },
  { q: "What happens when I archive a folder?", a: "It moves out of your way into Archive. Everything in it stays in your library and in search, and you can bring it back at any time." },
  { q: "How do I distill a note?", a: "Open it and choose “Read and distill”. Select words to make them bold or highlight them, then write a short summary in your own words. You don't need to do this for everything, only for what you come back to." },
  { q: "Can I change the text of a note?", a: "Yes, for Markdown and text notes. Open the note and choose “Edit text”. Other files and links keep their original text, but you can still mark and summarize them." },
  { q: "Where do the AI answers come from?", a: "From your own saved items. Numbers show which item a statement came from, so you can check it. If your notes lack something, AI can add general knowledge in a separate, marked box; turn on “Only use my notes” to leave that out. AI can still make mistakes." },
  { q: "Can I ask in my own language?", a: <>Yes, also about items in another language. The answer comes in the language you ask in, or in the one you choose in <Link to="/settings?tab=account" className="text-primary underline">Settings</Link>.</> },
  { q: "What is the AI summary?", a: "A short summary written by AI when you save something. Your own summary, which you write when you distill a note, is kept separately and is never replaced by it." },
  { q: "Who can see my notes?", a: "Only you, unless you share an item with someone, make it public, or create a link to a notebook. If AI is turned on for this app, the text of everything you save is sent to the AI provider (Google) so it can be searched, summarized and used in answers." },
  { q: "What do people see when I share a notebook?", a: "Your draft, your name, and each note's title, summary and highlights. Markdown and text notes are included in full. It is a copy: later changes stay private until you update it, and you can stop sharing at any time." },
  { q: "Can I take my notes with me?", a: "Yes. Settings has an export of your notes' details, highlights, summaries and notebooks. Original files are downloaded one by one from each item." },
];

const Faq: React.FC = () => (
  <div className="mx-auto max-w-3xl space-y-6">
    <header className="space-y-2">
      <h1 className="text-3xl font-semibold">Questions and answers</h1>
      <p className="text-muted-foreground">New here? The first two answers are enough to begin.</p>
    </header>
    <div className="surface-card divide-y divide-border">
      {QUESTIONS.map(({ q, a }, index) => (
        <details key={q} open={index < 2} className="p-4">
          <summary className="cursor-pointer text-lg font-semibold">{q}</summary>
          <p className="mt-2 max-w-prose leading-relaxed">{a}</p>
        </details>
      ))}
    </div>
  </div>
);

export default Faq;
