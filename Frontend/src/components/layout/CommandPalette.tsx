import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  BookOpen, CalendarCheck, Folder as FolderIcon, FolderPlus, House, Library, Link2, MessageSquare, NotebookPen, Pencil, Settings, Upload, Waypoints,
} from "lucide-react";
import { ItemThumb } from "@/components/items/ItemCover";
import { CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { contentApi } from "@/lib/api";
import { kindLabel } from "@/lib/format";
import type { AddContentMode } from "@/components/AddContentDialog";
import type { Folder } from "@/types/api";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: Folder[];
  onOpenAdd: (mode: AddContentMode) => void;
  onCreateFolder: () => void;
}

/** Finds saved items first, then offers to ask AI, then pages and actions. */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onOpenChange, folders, onOpenAdd, onCreateFolder }) => {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState("");
  const typed = text.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(typed), 150);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const found = useQuery({
    queryKey: ["content", "palette", q],
    queryFn: async () => (await contentApi.listMine(q ? { q, limit: 7 } : { sort: "opened", limit: 5 })).data,
    enabled: open,
    placeholderData: keepPreviousData,
  });

  const change = (next: boolean) => {
    onOpenChange(next);
    if (!next) setText("");
  };
  const run = (action: () => void) => () => {
    change(false);
    action();
  };

  const matches = (label: string) => !typed || label.toLowerCase().includes(typed.toLowerCase());
  const actions = [
    { label: "Save a link", icon: Link2, run: () => onOpenAdd("url") },
    { label: "Upload a file", icon: Upload, run: () => onOpenAdd("file") },
    { label: "Write a note", icon: Pencil, run: () => onOpenAdd("note") },
    { label: "New folder", icon: FolderPlus, run: onCreateFolder },
    { label: "Weekly review", icon: CalendarCheck, run: () => navigate("/review") },
    { label: "Home", icon: House, run: () => navigate("/dashboard") },
    { label: "Library", icon: Library, run: () => navigate("/library") },
    { label: "Chats", icon: MessageSquare, run: () => navigate("/ask") },
    { label: "Map", icon: Waypoints, run: () => navigate("/graph") },
    { label: "Notebooks", icon: NotebookPen, run: () => navigate("/notebooks") },
    { label: "Settings", icon: Settings, run: () => navigate("/settings") },
    { label: "Guide", icon: BookOpen, run: () => navigate("/docs") },
  ].filter((action) => matches(action.label));
  const places = typed ? folders.filter((folder) => matches(folder.name)).slice(0, 5) : [];
  const items = found.data ?? [];

  // The best match is chosen, so Enter opens it. Results that belong to older words don't count.
  const current = q === typed && !found.isPlaceholderData;
  const first = current && items[0] ? `item ${items[0]._id}` : typed ? "ask" : "go Save a link";
  useEffect(() => setChosen(first), [first, typed]);
  // Results come and go while typing. If the chosen line is gone, choose the best one again, or Enter does nothing.
  const lines = [
    ...items.map((item) => `item ${item._id}`), ...(typed ? ["ask"] : []),
    ...places.map((folder) => `folder ${folder._id}`), ...actions.map((action) => `go ${action.label}`),
  ];
  const lost = open && !lines.includes(chosen);
  useEffect(() => {
    if (lost) setChosen(first);
  }, [lost, chosen, first]);

  return (
    // The server and the lines above decide what matches, so the list must not filter again.
    <CommandDialog open={open} onOpenChange={change} shouldFilter={false} value={chosen} onValueChange={setChosen}>
      <CommandInput placeholder="Search your notes, or ask a question" value={text} onValueChange={setText} />
      <CommandList className="max-h-[60vh]">
        {items.length > 0 && (
          <CommandGroup heading={typed ? "Your notes" : "Opened last"}>
            {items.map((item) => (
              <CommandItem key={item._id} value={`item ${item._id}`} onSelect={run(() => navigate(`/view/${item._id}`))}>
                <ItemThumb item={item} className="mr-3 h-9 w-9" />
                <span dir="auto" className="min-w-0 flex-1 truncate">{item.title}</span>
                <span className="ml-3 shrink-0 text-subtle-foreground">{kindLabel(item)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {typed && found.isSuccess && current && !items.length && (
          <p className="px-4 pt-4 text-sm text-muted-foreground">No title, description or tag has these words. Ask looks inside everything you saved.</p>
        )}
        {typed && (
          <CommandGroup heading="Ask">
            <CommandItem value="ask" onSelect={run(() => navigate(`/ask?q=${encodeURIComponent(typed)}`))}>
              <MessageSquare className="mr-3 h-4 w-4" /> <span className="min-w-0 truncate">Ask “{typed}”</span>
            </CommandItem>
          </CommandGroup>
        )}
        {places.length > 0 && (
          <CommandGroup heading="Folders">
            {places.map((folder) => (
              <CommandItem key={folder._id} value={`folder ${folder._id}`} onSelect={run(() => navigate(`/library?folder=${folder._id}`))}>
                <FolderIcon className="mr-3 h-4 w-4" /> {folder.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {actions.length > 0 && (
          <CommandGroup heading="Go to">
            {actions.map(({ label, icon: Icon, run: action }) => (
              <CommandItem key={label} value={`go ${label}`} onSelect={run(action)}><Icon className="mr-3 h-4 w-4" /> {label}</CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
};
