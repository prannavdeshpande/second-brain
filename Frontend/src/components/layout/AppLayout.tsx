import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Menu, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import AddContentDialog, { type AddContentMode, type CaptureStart } from "@/components/AddContentDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { FolderDialog } from "@/components/FolderDialog";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { foldersApi, userApi } from "@/lib/api";
import { safeHttpUrl } from "@/lib/format";
import type { Folder } from "@/types/api";

interface AppLayoutContextValue {
  folders: Folder[];
  openAddContent: (mode?: AddContentMode, folderId?: string | null, start?: CaptureStart) => void;
  openCreateFolder: () => void;
  openRenameFolder: (folder: Folder) => void;
  openDeleteFolder: (folder: Folder) => void;
  refreshWorkspace: () => void;
}

const AppLayoutContext = React.createContext<AppLayoutContextValue | null>(null);

export function useWorkspace(): AppLayoutContextValue {
  const ctx = React.useContext(AppLayoutContext);
  if (!ctx) throw new Error("useWorkspace must be used within AppLayout");
  return ctx;
}

const NARROW = "sb_sidebar_collapsed";
/** Whether keys and pasted text belong to something the person is writing in. */
const isWriting = (target: EventTarget | null) =>
  target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]"));

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();
  const main = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(() => window.localStorage.getItem(NARROW) === "true");
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [capture, setCapture] = useState<{ open: boolean; mode: AddContentMode; folderId: string | null; start?: CaptureStart }>({ open: false, mode: "url", folderId: null });
  const [folderForm, setFolderForm] = useState<{ open: boolean; folder: Folder | null }>({ open: false, folder: null });
  const [deleting, setDeleting] = useState<Folder | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: folders = [] } = useQuery({ queryKey: ["folders"], queryFn: async () => (await foldersApi.list()).data });
  const { data: stats } = useQuery({ queryKey: ["user-stats"], queryFn: async () => (await userApi.stats()).data });

  const openAddContent = useCallback((mode: AddContentMode = "url", folderId: string | null = null, start?: CaptureStart) => {
    setCapture({ open: true, mode, folderId, start });
  }, []);
  const refreshWorkspace = useCallback(() => {
    for (const key of ["content", "folders", "user-stats", "user-activity", "review"]) void queryClient.invalidateQueries({ queryKey: [key] });
  }, [queryClient]);

  useEffect(() => {
    setMenuOpen(false);
    main.current?.scrollTo(0, 0);
  }, [pathname, search]);

  // C opens the save dialog. A link pasted or a file dropped anywhere goes straight into it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && !e.altKey && !isWriting(e.target)) {
        e.preventDefault();
        openAddContent();
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isWriting(e.target)) return;
      const file = e.clipboardData?.files[0];
      const url = safeHttpUrl(e.clipboardData?.getData("text").trim());
      if (file) openAddContent("file", null, { file });
      else if (url) openAddContent("url", null, { url });
    };
    const holdsFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const onDragOver = (e: DragEvent) => { if (holdsFiles(e)) e.preventDefault(); };
    const onDrop = (e: DragEvent) => {
      if (!holdsFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (file && !isWriting(e.target)) openAddContent("file", null, { file });
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [openAddContent]);

  const openCreateFolder = useCallback(() => setFolderForm({ open: true, folder: null }), []);
  const openRenameFolder = useCallback((folder: Folder) => setFolderForm({ open: true, folder }), []);

  const archiveFolder = async (folder: Folder) => {
    try {
      await foldersApi.update(folder._id, { archived: !folder.archivedAt });
      toast.success(folder.archivedAt ? `"${folder.name}" is active again` : `"${folder.name}" archived`);
      refreshWorkspace();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change this folder.");
    }
  };
  const deleteFolder = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await foldersApi.remove(deleting._id);
      toast.success(`Deleted "${deleting.name}". Its items are still in your library.`);
      setDeleting(null);
      refreshWorkspace();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the folder.");
    } finally {
      setBusy(false);
    }
  };

  const context = useMemo(
    () => ({ folders, openAddContent, openCreateFolder, openRenameFolder, openDeleteFolder: setDeleting, refreshWorkspace }),
    [folders, openAddContent, openCreateFolder, openRenameFolder, refreshWorkspace],
  );
  const sidebar = {
    folders,
    totalContents: stats?.totalContents,
    onSave: () => { setMenuOpen(false); openAddContent(); },
    onSearch: () => { setMenuOpen(false); setPaletteOpen(true); },
    onCreateFolder: () => { setMenuOpen(false); openCreateFolder(); },
    onRenameFolder: openRenameFolder,
    onArchiveFolder: (folder: Folder) => void archiveFolder(folder),
    onDeleteFolder: setDeleting,
  };

  return (
    <AppLayoutContext.Provider value={context}>
      <div className="flex h-dvh overflow-hidden">
        <div className="hidden lg:block">
          <AppSidebar
            {...sidebar}
            collapsed={narrow}
            onToggleCollapse={() => setNarrow((now) => {
              window.localStorage.setItem(NARROW, String(!now));
              return !now;
            })}
          />
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-60 p-0 sm:max-w-none">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">Pages and folders</SheetDescription>
            <AppSidebar {...sidebar} />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-1 border-b border-border px-2 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] lg:hidden">
            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Menu" onClick={() => setMenuOpen(true)}><Menu className="h-5 w-5" /></Button>
            <button type="button" onClick={() => setPaletteOpen(true)} className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded bg-hover px-3 text-muted-foreground">
              <Search className="h-4 w-4 shrink-0" /> Search or ask
            </button>
            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Save something" onClick={() => openAddContent()}><Plus className="h-5 w-5" /></Button>
          </header>
          <main ref={main} className="flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            <div className="mx-auto w-full max-w-[96rem] px-4 py-6 sm:px-8 lg:px-10">{children}</div>
          </main>
        </div>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} folders={folders} onOpenAdd={openAddContent} onCreateFolder={openCreateFolder} />
      <AddContentDialog
        open={capture.open}
        onOpenChange={(open) => setCapture((now) => ({ ...now, open }))}
        folders={folders}
        defaultMode={capture.mode}
        defaultFolderId={capture.folderId}
        start={capture.start}
        onCreated={refreshWorkspace}
      />
      <FolderDialog
        open={folderForm.open}
        onOpenChange={(open) => setFolderForm((now) => ({ ...now, open }))}
        folder={folderForm.folder}
        onSuccess={refreshWorkspace}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete "${deleting?.name ?? "folder"}"?`}
        description="Only the folder goes. Everything in it stays in your library."
        confirmLabel="Delete folder"
        destructive
        loading={busy}
        onConfirm={() => void deleteFolder()}
      />
    </AppLayoutContext.Provider>
  );
};
