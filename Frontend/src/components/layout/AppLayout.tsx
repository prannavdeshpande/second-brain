import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, Monitor, Moon, Search, Sparkles, Sun, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import AddContentDialog, { type AddContentMode } from "@/components/AddContentDialog";
import { FolderDialog } from "@/components/FolderDialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { foldersApi, userApi } from "@/lib/api";
import type { ContentItem, Folder } from "@/types/api";
import { cn } from "@/lib/utils";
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
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("sb_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Add Content modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddContentMode>("file");
  const [addFolderId, setAddFolderId] = useState<string | null>(null);

  // Folder modal state
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null);
  const [deletingFolderBusy, setDeletingFolderBusy] = useState(false);

  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");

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
    void queryClient.invalidateQueries({ queryKey: ["review"] });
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

  const handleArchiveFolder = async (folder: Folder) => {
    try {
      await foldersApi.update(folder._id, { archived: !folder.archivedAt });
      toast.success(folder.archivedAt ? `"${folder.name}" is active again` : `"${folder.name}" archived`);
      refreshWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change this folder.");
    }
  };

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) {
      setPaletteOpen(true);
      return;
    }
    navigate(`/library?q=${encodeURIComponent(q)}`);
    setSearchText("");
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
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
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
            onArchiveFolder={(folder) => void handleArchiveFolder(folder)}
            onDeleteFolder={(f) => setDeletingFolder(f)}
          />
        </div>

        {/* Mobile Sidebar Drawer */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[264px] border-sidebar-border bg-sidebar p-0">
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
              onArchiveFolder={(folder) => void handleArchiveFolder(folder)}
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
          {/* Sticky Stitch Top Command Header */}
          <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
              <div className="flex flex-1 items-center gap-2 max-w-xl">
                <Button
                  variant="outline"
                  size="icon"
                  className="shrink-0 lg:hidden"
                  aria-label="Open navigation"
                  onClick={() => setMobileOpen(true)}
                >
                  <Menu className="h-4 w-4" />
                </Button>

                <form
                  onSubmit={handleHeaderSearch}
                  role="search"
                  className="relative flex w-full items-center rounded-md border border-border bg-surface-low transition-colors focus-within:border-primary"
                >
                  <Search className="ml-3 h-4 w-4 shrink-0 text-muted-foreground" />
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    aria-label="Search your Second Brain"
                    placeholder="Search notes, PDFs, URLs, or ask AI..."
                    className="w-full border-0 bg-transparent px-2.5 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
                  />
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="Open command palette"
                    className="mr-2 shrink-0 rounded-sm bg-surface-high px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
                  >
                    {isMac ? "⌘K" : "Ctrl K"}
                  </button>
                </form>
              </div>

              {/* Right Global Actions */}
              <div className="flex shrink-0 items-center gap-2">
                {/* 3-Way Appearance Quick-Switcher */}
                <div
                  role="radiogroup"
                  aria-label="Appearance theme"
                  className="hidden items-center rounded border border-border bg-surface-low p-0.5 md:flex"
                >
                  {[
                    { mode: "light", label: "Light theme", icon: Sun },
                    { mode: "dark", label: "Dark theme", icon: Moon },
                    { mode: "system", label: "System theme", icon: Monitor },
                  ].map(({ mode, label, icon: Icon }) => {
                    const active = (theme || "dark") === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={label}
                        onClick={() => setTheme(mode)}
                        className={cn(
                          "flex h-7 w-7 items-center justify-center rounded-sm transition-colors",
                          active
                            ? "bg-primary-container text-primary-on-container"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  className="hidden h-9 px-3.5 text-sm sm:inline-flex"
                  onClick={() => openAddContent("file")}
                >
                  <Upload className="h-4 w-4" />
                  Upload Source
                </Button>

                <Button
                  variant="hero"
                  size="sm"
                  className="h-9 px-3 sm:px-3.5 text-sm"
                  aria-label="Ask My Brain"
                  onClick={() => navigate("/ask")}
                >
                  <Sparkles className="h-4 w-4" />
                  <span className="hidden sm:inline">Ask My Brain</span>
                </Button>
              </div>
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 overflow-y-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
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
