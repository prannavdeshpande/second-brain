import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CaptureBox } from "@/components/home/CaptureBox";
import { ItemCard, Masonry } from "@/components/items/ItemCard";
import { ItemCover, mayHavePicture, TitleCover } from "@/components/items/ItemCover";
import { itemActions, ItemDialogs } from "@/components/items/ItemDialogs";
import { useWorkspace } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useColumns } from "@/hooks/useColumns";
import { useContentActions } from "@/hooks/useContentActions";
import { contentApi, reviewApi, searchApi } from "@/lib/api";
import { deadlineLabel } from "@/lib/folders";
import { kindLabel, plainText } from "@/lib/format";
import { cn } from "@/lib/utils";
import { UNSETTLED_STATUSES, type ContentItem, type Review } from "@/types/api";

const HOW_SOON = 14 * 86_400_000;

/** Something the person marked. Until there is one, what their newest item says. */
const Spotlight: React.FC<{ review: Review; items: ContentItem[] }> = ({ review, items }) => {
  const { spotlight } = review;
  const summarized = items.find((item) => item.aiSummary);
  const shown = spotlight ?? summarized;
  if (!shown) return null;
  // The first two sentences are enough to remember it by.
  const text = spotlight?.quote ?? plainText(summarized?.aiSummary ?? "").match(/^(.{40,220}?[.!?।])(\s|$)/)?.[1] ?? plainText(summarized?.aiSummary ?? "").slice(0, 200);
  return (
    <section aria-label={spotlight ? "One of your highlights" : "From something you saved"} className="space-y-4">
      <p className="text-sm text-subtle-foreground">{spotlight ? "One of your highlights" : "In short, from something you saved"}</p>
      <blockquote dir="auto" className="max-w-[30ch] break-words font-headline text-2xl font-medium sm:text-quote">
        {spotlight ? <mark className="box-decoration-clone bg-highlight px-1 text-highlight-foreground">{text}</mark> : text}
      </blockquote>
      <p className="text-muted-foreground"><span dir="auto">{shown.title}</span></p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild><Link to={`/library/${shown._id}`}>{spotlight ? "Open" : "Read and highlight"}</Link></Button>
        <Button variant="ghost" size="sm" asChild><Link to={`/ask?about=${shown._id}`}>Ask about it</Link></Button>
      </div>
    </section>
  );
};

const Step: React.FC<{ to: string; note?: string; urgent?: boolean; children: React.ReactNode }> = ({ to, note, urgent, children }) => (
  <li className="border-b border-border last:border-0">
    <Link to={to} className="flex items-baseline justify-between gap-4 py-3 outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
      <span className="min-w-0 break-words">{children}</span>
      {note && <span className={cn("shrink-0 text-sm", urgent ? "text-primary" : "text-subtle-foreground")}>{note}</span>}
    </Link>
  </li>
);

/** At most four things worth doing, all of them facts about this library. */
const ThisWeek: React.FC<{ review: Review; reading: number }> = ({ review, reading }) => {
  const { inbox, projects, toDistill, resurface } = review;
  const due = projects.filter((p) => p.deadline && Date.parse(p.deadline) - Date.now() < HOW_SOON).slice(0, 2);
  const aimless = projects.find((p) => !p.goal);
  const steps = [
    ...due.map((p) => {
      const { text, late } = deadlineLabel(p.deadline as string);
      return <Step key={p._id} to={`/library?folder=${p._id}`} note={text} urgent={late || /^(Due|[0-7] day)/.test(text)}>{p.name}</Step>;
    }),
    inbox.count > 0 && <Step key="inbox" to="/review">{inbox.count === 1 ? "Find a place for 1 new item" : `Find a place for ${inbox.count} new items`}</Step>,
    aimless && <Step key="goal" to="/review" note="project">Give “{aimless.name}” a goal</Step>,
    toDistill.items[0] && <Step key="distill" to={`/library/${toDistill.items[0]._id}`} >Read “{toDistill.items[0].title}” and highlight the best of it</Step>,
    resurface && <Step key="old" to={`/view/${resurface._id}`} note="not opened lately">{resurface.title}</Step>,
  ].filter(Boolean).slice(0, 4);
  return (
    <section>
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-xl">This week</h2>
        <Link to="/review" className="text-sm text-muted-foreground hover:text-foreground">Weekly review</Link>
      </div>
      {steps.length ? <ul>{steps}</ul> : <p className="py-3 text-muted-foreground">Nothing is waiting for you.</p>}
      {reading > 0 && <p className="py-3 text-sm text-muted-foreground" role="status">Reading {reading} new item{reading === 1 ? "" : "s"}. You can keep working.</p>}
    </section>
  );
};

const Continue: React.FC<{ item: ContentItem }> = ({ item }) => {
  const picture = mayHavePicture(item);
  const plain = <TitleCover id={item._id} title={item.title} className="h-36" />;
  return (
    <Link to={`/view/${item._id}`} className="surface-card surface-card-hover block overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {picture ? <ItemCover item={item} className="h-36 border-b border-border" fallback={plain} /> : plain}
      <div className="px-4 py-3">
        {picture && <p dir="auto" className="truncate font-semibold">{item.title}</p>}
        <p className="text-sm text-subtle-foreground">{kindLabel(item)}</p>
      </div>
    </Link>
  );
};

const FirstSteps: React.FC = () => {
  const { openAddContent } = useWorkspace();
  return (
    <section className="max-w-2xl space-y-4 pt-6">
      <h1 className="text-2xl sm:text-quote">Save one thing you want to remember.</h1>
      <p className="max-w-prose text-lg text-muted-foreground">
        A video you liked, an article you never finished, a photo of a whiteboard. It is read for you, so you can
        search it, ask about it and find it again when you need it.
      </p>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => openAddContent("url")}>Save a link</Button>
        <Button variant="outline" onClick={() => openAddContent("file")}>Upload a file</Button>
        <Button variant="outline" onClick={() => openAddContent("note")}>Write a note</Button>
      </div>
    </section>
  );
};

const Dashboard: React.FC = () => {
  const { folders } = useWorkspace();
  const actions = useContentActions();
  const columns = Math.min(useColumns(), 3);
  const newest = useQuery({
    queryKey: ["content", "newest"],
    queryFn: async () => contentApi.listMine({ limit: 12 }),
    refetchInterval: (q) => (q.state.data?.data.some((i) => i.status && UNSETTLED_STATUSES.has(i.status)) ? 4000 : false),
  });
  const opened = useQuery({ queryKey: ["content", "opened"], queryFn: async () => (await contentApi.listMine({ sort: "opened", limit: 3 })).data, staleTime: 0 });
  const review = useQuery({ queryKey: ["review"], queryFn: async () => (await reviewApi.get()).data, staleTime: 0 });
  const status = useQuery({ queryKey: ["ai-status"], queryFn: async () => (await searchApi.status()).data, refetchInterval: 60_000 });

  const items = newest.data?.data ?? [];
  const recent = opened.data ?? [];
  // What is in one row is not repeated in the next.
  const fresh = items.filter((item) => !recent.some((r) => r._id === item._id)).slice(0, 6);
  const reading = items.filter((i) => i.status && UNSETTLED_STATUSES.has(i.status)).length;
  const isNew = newest.data?.total === 0;

  return (
    <div className="space-y-12 pb-12">
      <CaptureBox />
      {status.data && !status.data.ai && (
        <p role="status" className="rounded-lg border border-border-strong p-4 text-muted-foreground">
          {status.data.processing
            ? "AI is not set up, so there are no answers or summaries. The server needs GOOGLE_API_KEY."
            : "The part that reads new items and answers questions isn't running. What you saved is safe, and new items will wait."}
        </p>
      )}
      {newest.isError ? (
        <div role="alert" className="space-y-3">
          <p>{newest.error.message}</p>
          <Button variant="outline" onClick={() => void newest.refetch()}>Try again</Button>
        </div>
      ) : isNew ? <FirstSteps /> : (
        <>
          <h1 className="sr-only">Home</h1>
          {review.data && newest.data ? (
            <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16">
              <Spotlight review={review.data} items={items} />
              <ThisWeek review={review.data} reading={reading} />
            </div>
          ) : !review.isError && (
            <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16" aria-hidden="true">
              <div className="space-y-3"><Skeleton className="h-9 w-4/5" /><Skeleton className="h-9 w-3/5" /></div>
              <div className="space-y-4"><Skeleton className="h-6 w-1/3" /><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-full" /></div>
            </div>
          )}
          {recent.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl">Pick up where you left off</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{recent.map((item) => <Continue key={item._id} item={item} />)}</div>
            </section>
          )}
          {fresh.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl">New in your library</h2>
                <Link to="/library" className="text-sm text-muted-foreground hover:text-foreground">See all</Link>
              </div>
              <Masonry columns={columns}>
                {fresh.map((item) => (
                  <ItemCard key={item._id} item={item} folderName={folders.find((f) => f._id === item.folder)?.name} onOpen={actions.openDetail} {...itemActions(actions)} />
                ))}
              </Masonry>
            </section>
          )}
        </>
      )}
      <ItemDialogs actions={actions} />
    </div>
  );
};

export default Dashboard;
