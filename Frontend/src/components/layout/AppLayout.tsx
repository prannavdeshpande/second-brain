import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, Moon, Plus, Search, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import AddContentDialog, { type AddContentMode } from "@/components/AddContentDialog";
import { FolderDialog } from "@/components/FolderDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { foldersApi, userApi } from "@/lib/api";
import type { ContentItem, Folder } from "@/types/api";
import { toast } from "sonner";

interface AppLayoutContextValue {
  folders: Folder[];
  openAddContent: (mode?: AddContentMode, folderId?: string | null) => void;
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

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("sb_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Add Content modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddContentMode>("file");
  const [addFolderId, setAddFolderId] = useState<string | null>(null);

  // Folder modal state
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null);
  const [deletingFolderBusy, setDeletingFolderBusy] = useState(false);

  const { data: folders = [] } = useQuery({
    queryKey: ["folders"],
    queryFn: async () => (await foldersApi.list()).data,
  });

  const { data: stats } = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("sb_sidebar_collapsed", String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshWorkspace = () => {
    void queryClient.invalidateQueries({ queryKey: ["content"] });
    void queryClient.invalidateQueries({ queryKey: ["folders"] });
    void queryClient.invalidateQueries({ queryKey: ["user-stats"] });
    void queryClient.invalidateQueries({ queryKey: ["user-activity"] });
  };

  const openAddContent = (mode: AddContentMode = "file", folderId: string | null = null) => {
    setAddMode(mode);
    setAddFolderId(folderId);
    setAddOpen(true);
  };

  const handleCreated = (_item: ContentItem) => {
    refreshWorkspace();
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deletingFolder) return;
    setDeletingFolderBusy(true);
    try {
      await foldersApi.remove(deletingFolder._id);
      toast.success(`Deleted "${deletingFolder.name}" — items moved to top level`);
      setDeletingFolder(null);
      refreshWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete folder.");
    } finally {
      setDeletingFolderBusy(false);
    }
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  return (
    <AppLayoutContext.Provider
      value={{
        folders,
        openAddContent,
        openCreateFolder: () => {
          setEditingFolder(null);
          setFolderDialogOpen(true);
        },
        openRenameFolder: (folder) => {
          setEditingFolder(folder);
          setFolderDialogOpen(true);
        },
        openDeleteFolder: (folder) => setDeletingFolder(folder),
        refreshWorkspace,
      }}
    >
      <div className="flex h-screen overflow-hidden bg-background bg-gradient-mesh">
        {/* Desktop Sidebar */}
        <div className="hidden h-full lg:block">
          <AppSidebar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapse}
            folders={folders}
            totalContents={stats?.totalContents ?? 0}
            onOpenAdd={() => openAddContent("file")}
            onCreateFolder={() => {
              setEditingFolder(null);
              setFolderDialogOpen(true);
            }}
            onRenameFolder={(f) => {
              setEditingFolder(f);
              setFolderDialogOpen(true);
            }}
            onDeleteFolder={(f) => setDeletingFolder(f)}
          />
        </div>

        {/* Mobile Drawer */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[270px] border-sidebar-border bg-sidebar p-0">
            <AppSidebar
              mobile
              collapsed={false}
              onToggleCollapse={() => {}}
              folders={folders}
              totalContents={stats?.totalContents ?? 0}
              onOpenAdd={() => {
                setMobileOpen(false);
                openAddContent("file");
              }}
              onCreateFolder={() => {
                setMobileOpen(false);
                setEditingFolder(null);
                setFolderDialogOpen(true);
              }}
              onRenameFolder={(f) => {
                setMobileOpen(false);
                setEditingFolder(f);
                setFolderDialogOpen(true);
              }}
              onDeleteFolder={(f) => {
                setMobileOpen(false);
                setDeletingFolder(f);
              }}
              onNavigate={() => setMobileOpen(false)}
            />
          </SheetContent>
        </Sheet>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Sticky Top Bar */}
          <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-background/70 px-4 backdrop-blur-xl sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </Button>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="flex h-9 w-full max-w-md items-center gap-2.5 rounded-lg border border-border/80 bg-secondary/50 px-3 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary/80 sm:text-sm"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">Search, jump, or ask AI...</span>
                <kbd className="hidden rounded border border-border bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
                  ⌘K
                </kbd>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() => openAddContent("file")}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
          </header>

          {/* Animated Scrollable Page Area */}
          <main className="flex-1 overflow-y-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8"
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Shared Modals */}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        folders={folders}
        onOpenAdd={(m) => openAddContent(m)}
      />

      <AddContentDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        folders={folders}
        defaultMode={addMode}
        defaultFolderId={addFolderId}
        onCreated={handleCreated}
      />

      <FolderDialog
        open={folderDialogOpen}
        onOpenChange={setFolderDialogOpen}
        folder={editingFolder}
        onSuccess={() => refreshWorkspace()}
      />

      <ConfirmDialog
        open={Boolean(deletingFolder)}
        onOpenChange={(next) => !next && setDeletingFolder(null)}
        title={`Delete "${deletingFolder?.name || "folder"}"?`}
        description="The folder will be removed, and all items inside it will safely move to the top level of your library."
        confirmLabel="Delete folder"
        destructive
        loading={deletingFolderBusy}
        onConfirm={handleConfirmDeleteFolder}
      />
    </AppLayoutContext.Provider>
  );
};
