import React, { useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { useWorkspace } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTRIBUTE, safeHttpUrl } from "@/lib/format";

/** One place to start: a link opens as a link, other text as a note. */
export const CaptureBox: React.FC = () => {
  const { openAddContent } = useWorkspace();
  const [text, setText] = useState("");
  const files = useRef<HTMLInputElement>(null);

  const go = (raw: string) => {
    const value = raw.trim();
    if (!value) return;
    const url = safeHttpUrl(value);
    openAddContent(url ? "url" : "note", null, url ? { url } : { note: value });
    setText("");
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); go(text); }}
      className="flex min-h-14 items-center gap-1.5 rounded-xl border border-input bg-card py-2 pl-4 pr-2 focus-within:border-foreground"
    >
      <label htmlFor="capture" className="sr-only">Save a link or a note</label>
      <input
        id="capture"
        value={text}
        autoComplete="off"
        placeholder="Paste a link or write a note"
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData("text");
          if (text || !safeHttpUrl(pasted.trim())) return;
          e.preventDefault();
          go(pasted);
        }}
        className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-subtle-foreground"
      />
      <input
        ref={files}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) openAddContent("file", null, { file });
          e.target.value = "";
        }}
      />
      {text.trim() ? (
        <Button type="submit" size="icon" aria-label="Continue"><ArrowUp className="h-4 w-4" /></Button>
      ) : (
        <Button type="button" variant="secondary" onClick={() => files.current?.click()}><span className="sm:hidden">File</span><span className="hidden sm:inline">Choose a file</span></Button>
      )}
    </form>
  );
};
