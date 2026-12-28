import React from "react";
import { useNavigate } from "react-router-dom";
import {
  FileCode2,
  Folder as FolderIcon,
  LayoutDashboard,
  Library,
  Link2,
  Network,
  Settings,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import type { Folder } from "@/types/api";
import type { AddContentMode } from "@/components/AddContentDialog";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: Folder[];
  onOpenAdd: (mode: AddContentMode) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  folders,
  onOpenAdd,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = React.useState("");

  const run = (fn: () => void) => {
    onOpenChange(false);
    setQuery("");
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Jump to a page, folder, action, or ask AI..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No matching commands.</CommandEmpty>

        {query.trim().length > 1 && (
          <CommandGroup heading="AI Semantic Search">
            <CommandItem onSelect={() => run(() => navigate(`/ask?q=${encodeURIComponent(query.trim())}`))}>
              <Sparkles className="mr-2 h-4 w-4 text-primary" />
              <span>Ask My Brain: &ldquo;{query.trim()}&rdquo;</span>
            </CommandItem>
          </CommandGroup>
        )}

        <CommandGroup heading="Quick actions">
          <CommandItem onSelect={() => run(() => onOpenAdd("file"))}>
            <Upload className="mr-2 h-4 w-4 text-primary" /> Upload file
          </CommandItem>
          <CommandItem onSelect={() => run(() => onOpenAdd("url"))}>
            <Link2 className="mr-2 h-4 w-4 text-cyan-400" /> Import URL
          </CommandItem>
          <CommandItem onSelect={() => run(() => onOpenAdd("note"))}>
            <FileCode2 className="mr-2 h-4 w-4 text-violet-400" /> Create Markdown note
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          <CommandItem onSelect={() => run(() => navigate("/dashboard"))}>
            <LayoutDashboard className="mr-2 h-4 w-4" /> Dashboard
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/library"))}>
            <Library className="mr-2 h-4 w-4" /> Content Library
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/ask"))}>
            <Sparkles className="mr-2 h-4 w-4" /> Ask My Brain
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/graph"))}>
            <Network className="mr-2 h-4 w-4" /> Knowledge Graph
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/settings"))}>
            <Settings className="mr-2 h-4 w-4" /> Settings
          </CommandItem>
        </CommandGroup>

        {folders.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Folders">
              {folders.map((folder) => (
                <CommandItem
                  key={folder._id}
                  onSelect={() => run(() => navigate(`/library?folder=${folder._id}`))}
                >
                  <FolderIcon className="mr-2 h-4 w-4 text-primary/80" />
                  <span className="flex-1 truncate">{folder.name}</span>
                  <span className="text-xs text-muted-foreground">{folder.itemCount}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
};
