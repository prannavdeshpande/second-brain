import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "next-themes";
import {
  Archive, ArchiveRestore, BookOpen, ChevronsUpDown, CircleHelp, CreditCard, FolderPlus, House, Library, LogOut,
  MessageSquare, MoreHorizontal, NotebookPen, PanelLeft, Pencil, Plus, Search, Settings, SunMoon, Trash2, Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { deadlineLabel, groupFolders } from "@/lib/folders";
import { getInitials } from "@/lib/format";
import type { Folder } from "@/types/api";
import { cn } from "@/lib/utils";

const VIEWS = [
  { to: "/dashboard", label: "Home", icon: House },
  { to: "/library", label: "Library", icon: Library },
  { to: "/ask", label: "Chats", icon: MessageSquare },
  { to: "/graph", label: "Map", icon: Waypoints },
  { to: "/notebooks", label: "Notebooks", icon: NotebookPen },
];
const ROW = "flex h-9 w-full items-center gap-2.5 rounded px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const REST = "text-muted-foreground hover:bg-hover hover:text-foreground";
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

interface AppSidebarProps {
  folders: Folder[];
  totalContents?: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onSave: () => void;
  onSearch: () => void;
  onCreateFolder: () => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onArchiveFolder: (folder: Folder) => void;
}

const FolderRow: React.FC<{ folder: Folder; active: boolean } & Pick<AppSidebarProps, "onRenameFolder" | "onDeleteFolder" | "onArchiveFolder">> =
  ({ folder, active, onRenameFolder, onDeleteFolder, onArchiveFolder }) => {
    const due = folder.deadline && !folder.archivedAt ? deadlineLabel(folder.deadline) : null;
    const soon = due && (due.late || Date.parse(folder.deadline as string) - Date.now() < 7 * 86_400_000);
    return (
      <li className={cn("group relative flex items-center rounded", active ? "bg-hover text-foreground" : REST)}>
        <NavLink to={`/library?folder=${folder._id}`} aria-current={active ? "page" : undefined} className={cn(ROW, "min-w-0 [@media(hover:none)]:pr-10")}>
          <span className="min-w-0 flex-1 truncate">{folder.name}</span>
          <span className={cn("shrink-0 text-xs tabular-nums [@media(hover:hover)]:group-hover:invisible", soon ? "text-primary" : "text-subtle-foreground")}>
            {soon ? due.text : folder.itemCount}
          </span>
        </NavLink>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Options for ${folder.name}`}
              className="absolute right-0.5 h-8 w-8 data-[state=open]:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => onRenameFolder(folder)}><Pencil className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onArchiveFolder(folder)}>
              {folder.archivedAt ? <><ArchiveRestore className="mr-2 h-4 w-4" /> Move out of archive</> : <><Archive className="mr-2 h-4 w-4" /> Archive</>}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDeleteFolder(folder)} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
    );
  };

export const AppSidebar: React.FC<AppSidebarProps> = ({
  folders, totalContents, collapsed = false, onToggleCollapse, onSave, onSearch, onCreateFolder, ...folderActions
}) => {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const activeFolder = pathname === "/library" ? new URLSearchParams(search).get("folder") : null;

  /** While the sidebar is narrow, its icons say their names when pointed at. */
  const named = (label: string, element: React.ReactElement) => (collapsed ? (
    <Tooltip key={label}>
      <TooltipTrigger asChild>{element}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  ) : element);
  const narrow = collapsed && "justify-center px-0";

  return (
    <aside className={cn("flex h-full shrink-0 flex-col border-r border-border bg-background transition-[width] duration-150", collapsed ? "w-16" : "w-60")}>
      <div className="flex flex-col gap-0.5 p-3 pb-2">
        <div className={cn("mb-2 flex h-9 items-center justify-between pl-2.5", collapsed && "justify-center pl-0")}>
          {!collapsed && <span className="font-headline text-lg font-semibold">Second Brain</span>}
          {onToggleCollapse && (
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onToggleCollapse} aria-label={collapsed ? "Widen sidebar" : "Narrow sidebar"}>
              <PanelLeft className="h-4 w-4" />
            </Button>
          )}
        </div>
        {named("Save something", (
          <Button onClick={onSave} aria-label="Save something" className={cn("mb-3 h-9 w-full justify-start gap-2.5 px-2.5", narrow)}>
            <Plus className="h-4 w-4" />{!collapsed && <>Save something <kbd className="ml-auto font-sans text-xs opacity-70">C</kbd></>}
          </Button>
        ))}
        {named("Search or ask", (
          <button type="button" onClick={onSearch} aria-label="Search or ask" className={cn(ROW, REST, narrow)}>
            <Search className="h-4 w-4 shrink-0" />
            {!collapsed && <>Search or ask <kbd className="ml-auto font-sans text-xs text-subtle-foreground">{isMac ? "⌘K" : "Ctrl K"}</kbd></>}
          </button>
        ))}
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {VIEWS.map(({ to, label, icon: Icon }) => {
            const active = (pathname === to || pathname.startsWith(`${to}/`)) && !activeFolder;
            return named(label, (
              <NavLink key={to} to={to} aria-label={label} aria-current={active ? "page" : undefined} className={cn(ROW, narrow, active ? "bg-hover font-medium text-foreground" : REST)}>
                <Icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
                {!collapsed && label}
                {!collapsed && to === "/library" && Boolean(totalContents) && (
                  <span className="ml-auto text-xs font-normal tabular-nums text-subtle-foreground">{totalContents?.toLocaleString()}</span>
                )}
              </NavLink>
            ));
          })}
        </nav>
      </div>

      {collapsed ? <div className="flex-1" /> : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {groupFolders(folders).map((group) => (
            <details key={group.key} open={group.key !== "archive" || group.folders.some((f) => f._id === activeFolder)} className="mt-3">
              <summary className="flex h-7 cursor-pointer list-none items-center rounded px-2.5 text-xs text-subtle-foreground hover:text-foreground">
                {group.label}
              </summary>
              <ul>
                {group.folders.map((folder) => <FolderRow key={folder._id} folder={folder} active={folder._id === activeFolder} {...folderActions} />)}
              </ul>
            </details>
          ))}
          <button type="button" onClick={onCreateFolder} className={cn(ROW, "mt-3 text-subtle-foreground hover:bg-hover hover:text-foreground")}>
            <FolderPlus className="h-4 w-4 shrink-0" /> New folder
          </button>
        </div>
      )}

      <div className="border-t border-border p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Account and settings" className={cn(ROW, "h-11", REST, narrow)}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-hover text-xs font-medium text-foreground">
                {getInitials(user?.name, user?.email)}
              </span>
              {!collapsed && <><span className="min-w-0 flex-1 truncate text-left text-foreground">{user?.name || user?.email}</span><ChevronsUpDown className="h-3.5 w-3.5" /></>}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user?.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate("/settings")}><Settings className="mr-2 h-4 w-4" /> Settings</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate("/pricing")}><CreditCard className="mr-2 h-4 w-4" /> Plans</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate("/faq")}><CircleHelp className="mr-2 h-4 w-4" /> Questions and answers</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate("/docs")}><BookOpen className="mr-2 h-4 w-4" /> Guide</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="flex items-center font-normal text-muted-foreground"><SunMoon className="mr-2 h-4 w-4" /> Appearance</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">Same as this device</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { logout(); navigate("/"); }}><LogOut className="mr-2 h-4 w-4" /> Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
};
