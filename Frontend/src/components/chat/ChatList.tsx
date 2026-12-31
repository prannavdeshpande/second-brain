import React, { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { chatsApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ChatListItem } from "@/types/api";

interface ChatListProps {
  chats: ChatListItem[];
  activeId: string | null;
  onOpen: (id: string | null) => void;
}

const DAY = 24 * 60 * 60 * 1000;

/** "Today", "Last 7 days"... The list is already sorted, so groups come out in order. */
function groupOf(date: string): string {
  const today = new Date().setHours(0, 0, 0, 0);
  const time = new Date(date).getTime();
  if (time >= today) return "Today";
  if (time >= today - DAY) return "Yesterday";
  if (time >= today - 7 * DAY) return "Last 7 days";
  return "Older";
}

export const ChatList: React.FC<ChatListProps> = ({ chats, activeId, onOpen }) => {
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<ChatListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["chats"] });

  const rename = async () => {
    if (!renaming) return;
    const { id, title } = renaming;
    setRenaming(null);
    if (!title.trim() || title.trim() === chats.find((c) => c._id === id)?.title) return;
    try {
      await chatsApi.rename(id, title.trim());
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not rename the chat.");
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await chatsApi.remove(deleting._id);
      if (deleting._id === activeId) onOpen(null);
      setDeleting(null);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the chat.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <nav aria-label="Chats" className="space-y-3">
      <Button variant="outline" className="w-full justify-start" onClick={() => onOpen(null)}>
        <Plus className="h-4 w-4" /> New chat
      </Button>
      {chats.length === 0 && <p className="px-2 text-sm text-muted-foreground">Your chats will be kept here.</p>}
      <ul className="space-y-0.5">
        {chats.map((chat, i) => {
          const group = groupOf(chat.updatedAt);
          return (
            <React.Fragment key={chat._id}>
              {(i === 0 || groupOf(chats[i - 1].updatedAt) !== group) && (
                <li className="px-2 pb-1 pt-3 text-xs text-muted-foreground">{group}</li>
              )}
              <li className={cn("group flex items-center rounded", chat._id === activeId ? "bg-surface-high" : "hover:bg-surface-container")}>
                {renaming?.id === chat._id ? (
                  <Input
                    autoFocus
                    aria-label="Chat name"
                    maxLength={200}
                    value={renaming.title}
                    className="h-9"
                    onChange={(e) => setRenaming({ id: chat._id, title: e.target.value })}
                    onBlur={() => void rename()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      dir="auto"
                      aria-current={chat._id === activeId}
                      onClick={() => onOpen(chat._id)}
                      className="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm"
                    >
                      {chat.title}
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Options for ${chat.title}`}
                          className="h-8 w-8 shrink-0 lg:opacity-0 lg:focus-visible:opacity-100 lg:group-hover:opacity-100 lg:data-[state=open]:opacity-100"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      {/* Without this the menu takes the focus back from the name field. */}
                      <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
                        <DropdownMenuItem onSelect={() => setRenaming({ id: chat._id, title: chat.title })}>
                          <Pencil className="mr-2 h-4 w-4" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDeleting(chat)} className="text-destructive">
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </li>
            </React.Fragment>
          );
        })}
      </ul>
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this chat?"
        description="Its questions and answers are removed for good. Your saved items stay."
        confirmLabel="Delete"
        destructive
        loading={busy}
        onConfirm={() => void remove()}
      />
    </nav>
  );
};
