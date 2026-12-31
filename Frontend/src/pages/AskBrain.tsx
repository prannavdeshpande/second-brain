import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Loader2, MessagesSquare, Plus } from "lucide-react";
import { ChatAnswer } from "@/components/chat/ChatAnswer";
import { ChatList } from "@/components/chat/ChatList";
import { PageState } from "@/components/common/PageState";
import { LanguageSelect } from "@/components/LanguageSelect";
import { useWorkspace } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { chatsApi, contentApi, userApi } from "@/lib/api";
import type { Chat } from "@/types/api";

const NOTES_ONLY = "sb_notes_only";

const AskBrain: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { openAddContent } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const chatId = params.get("chat");
  const aboutNew = params.get("about");
  const asked = params.get("q");

  // For this visit only; the lasting choice is in Settings.
  const [chosen, setChosen] = useState<string | null>(null);
  const language = chosen ?? user?.language ?? "";
  const [notesOnly, setNotesOnly] = useState(() => window.localStorage.getItem(NOTES_ONLY) === "true");
  const [input, setInput] = useState("");
  // Which chat the question belongs to, so that it doesn't show up in another one meanwhile.
  const [pending, setPending] = useState<{ chatId: string | null; question: string } | null>(null);
  const [failure, setFailure] = useState<{ chatId: string | null; message: string } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const chats = useQuery({ queryKey: ["chats"], queryFn: async () => (await chatsApi.list()).data });
  const chat = useQuery({
    queryKey: ["chat", chatId],
    queryFn: async () => (await chatsApi.get(chatId as string)).data,
    enabled: Boolean(chatId),
  });
  const about = chatId ? chat.data?.about ?? null : aboutNew;
  const item = useQuery({
    queryKey: ["content", "one", about],
    queryFn: async () => (await contentApi.get(about as string)).data,
    enabled: Boolean(about),
    retry: false,
  });
  const stats = useQuery({ queryKey: ["user-stats"], queryFn: async () => (await userApi.stats()).data });

  const messages = chatId ? chat.data?.messages ?? [] : [];
  const waiting = pending?.chatId === chatId ? pending.question : null;
  const error = failure?.chatId === chatId ? failure.message : null;
  const empty = !chatId && !waiting;
  const count = messages.length;
  useEffect(() => {
    if (count || waiting) end.current?.scrollIntoView({ block: "end" });
  }, [chatId, count, waiting]);

  const open = (id: string | null) => {
    setListOpen(false);
    setFailure(null);
    setParams(id ? { chat: id } : {});
    if (!id) box.current?.focus();
  };

  const send = async (raw: string) => {
    const question = raw.trim();
    if (!question || pending) return;
    setPending({ chatId, question });
    setFailure(null);
    setInput("");
    const options = { language, general: !notesOnly };
    try {
      if (chatId) {
        const { data } = await chatsApi.send(chatId, question, options);
        queryClient.setQueryData(["chat", chatId], (old?: Chat) => old && { ...old, messages: [...old.messages, data] });
      } else {
        const { data } = await chatsApi.start(question, { ...options, about: aboutNew ?? undefined });
        queryClient.setQueryData(["chat", data._id], data);
        // Unless the person has gone to another chat or page in the meantime.
        if (!new URLSearchParams(window.location.search).get("chat") && window.location.pathname === "/ask") {
          setParams({ chat: data._id }, { replace: true });
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["chats"] });
    } catch (e) {
      setFailure({ chatId, message: e instanceof Error ? e.message : "The question could not be answered." });
      setInput((now) => now || question);
    } finally {
      setPending(null);
    }
  };

  // A question from another page starts a new chat. Once only, also when React runs effects twice.
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!asked?.trim() || started.current === asked) return;
    started.current = asked;
    setParams(aboutNew ? { about: aboutNew } : {}, { replace: true });
    void send(asked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const total = stats.data?.totalContents;
  const suggestions = useMemo(() => {
    if (about) return ["Summarize this in five points.", "What should I remember from this?", "What questions does this leave open?"];
    const tag = stats.data?.tags[0]?.name;
    return [
      "What are the most important ideas in my notes?",
      ...(tag ? [`What do my notes say about ${tag}?`] : []),
      "What did I save recently, and why might it matter?",
    ];
  }, [about, stats.data]);

  const list = <ChatList chats={chats.data ?? []} activeId={chatId} onOpen={open} />;

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="hidden lg:block"><div className="sticky top-6 max-h-[calc(100vh-8rem)] overflow-y-auto">{list}</div></aside>

      <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-3xl flex-col">
        <div className="mb-4 flex items-center gap-2">
          <Sheet open={listOpen} onOpenChange={setListOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="lg:hidden"><MessagesSquare className="h-4 w-4" /> Chats</Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[290px] overflow-y-auto bg-background p-4 pt-12">
              <SheetTitle className="sr-only">Chats</SheetTitle>
              <SheetDescription className="sr-only">Open an earlier chat or start a new one</SheetDescription>
              {list}
            </SheetContent>
          </Sheet>
          <h1 dir="auto" className="min-w-0 flex-1 truncate text-xl font-bold">
            {chatId ? chats.data?.find((c) => c._id === chatId)?.title ?? chat.data?.title ?? "Chat" : "New chat"}
          </h1>
          {chatId && <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => open(null)}><Plus className="h-4 w-4" /> New</Button>}
        </div>

        <div className="flex-1 space-y-8 pb-8" aria-live="polite">
          {chatId && chat.isError && <PageState error={chat.error} onRetry={() => void chat.refetch()} />}
          {chatId && chat.isLoading && <PageState />}
          {empty && (
            <div className="space-y-4 pt-[12vh]">
              <h2 className="text-3xl font-bold">What do you want to know?</h2>
              <p className="max-w-prose text-muted-foreground">
                {total === 0
                  ? "Save something first, and you can ask questions about it here."
                  : "Answers use what you saved and show where it comes from. You can ask follow-up questions, in any language."}
              </p>
              {total === 0 ? (
                <Button onClick={() => openAddContent("url")}><Plus className="h-4 w-4" /> Save something</Button>
              ) : (
                <div className="flex flex-col items-start gap-2">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => void send(s)} className="rounded-lg border border-border px-4 py-2 text-left text-sm hover:border-primary">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {messages.map((m) => (
            <div key={m._id} className="space-y-4">
              <Question text={m.question} />
              <ChatAnswer message={m} />
            </div>
          ))}
          {waiting && (
            <div className="space-y-4">
              <Question text={waiting} />
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Looking through your notes…
              </p>
            </div>
          )}
          {error && <p role="alert" className="rounded-lg border border-destructive/50 p-4 text-sm">{error}</p>}
          <div ref={end} />
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); void send(input); }}
          className="sticky bottom-0 -mx-1 space-y-2 bg-background px-1 pb-2 pt-1"
        >
          {about && (
            <p className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span className="min-w-0 truncate">This chat is only about <strong dir="auto">{item.data?.title ?? "one item"}</strong></span>
              <Button type="button" size="sm" variant="ghost" onClick={() => open(null)}>Ask everything</Button>
            </p>
          )}
          <div className="flex items-end gap-2 rounded-xl border border-border-strong bg-surface-low p-2 focus-within:border-primary">
            <label htmlFor="ask-input" className="sr-only">Your question</label>
            <textarea
              ref={box}
              id="ask-input"
              dir="auto"
              rows={Math.min(6, Math.max(1, input.split("\n").length, Math.ceil(input.length / 70)))}
              maxLength={2000}
              value={input}
              placeholder={count ? "Ask a follow-up question" : "Ask anything"}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Enter also confirms a word while typing in Hindi, Japanese and others.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              className="max-h-48 flex-1 resize-none bg-transparent px-2 py-1.5 text-base focus:outline-none"
            />
            <Button type="submit" size="icon" aria-label="Send" disabled={Boolean(pending) || !input.trim()}>
              <ArrowUp className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Switch
                id="notes-only"
                checked={notesOnly}
                onCheckedChange={(on) => {
                  setNotesOnly(on);
                  window.localStorage.setItem(NOTES_ONLY, String(on));
                }}
              />
              <Label htmlFor="notes-only" className="font-normal">Only use my notes</Label>
            </div>
            <label htmlFor="ask-language" className="sr-only">Answer language</label>
            <LanguageSelect id="ask-language" className="h-8 w-44 text-xs" value={language} automatic="Same as my question" onChange={setChosen} />
          </div>
        </form>
      </div>
    </div>
  );
};

const Question: React.FC<{ text: string }> = ({ text }) => (
  <p dir="auto" className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-surface-high px-4 py-2.5 text-base">{text}</p>
);

export default AskBrain;
