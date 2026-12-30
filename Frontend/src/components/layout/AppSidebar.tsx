import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  CreditCard,
  Folder as FolderIcon,
  Folders,
  FolderPlus,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Network,
  NotebookPen,
  Pencil,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Logo } from "@/components/common/Logo";
import { useAuth } from "@/contexts/AuthContext";
import { groupFolders } from "@/lib/folders";
import { getInitials } from "@/lib/format";
import type { Folder } from "@/types/api";
import { cn } from "@/lib/utils";

const FOLDER_COLORS = [
  "text-primary",
  "text-secondary-accent",
  "text-tertiary",
  "text-muted-foreground",
];

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  folders: Folder[];
  totalContents?: number;
  onOpenAdd: () => void;
  onCreateFolder: () => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onArchiveFolder: (folder: Folder) => void;
  onNavigate?: () => void;
  mobile?: boolean;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  folders,
  totalContents = 0,
  onOpenAdd,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onArchiveFolder,
  onNavigate,
  mobile = false,
}) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isCollapsed = mobile ? false : collapsed;
  const activeFolderId = new URLSearchParams(location.search).get("folder");

  const navItems: Array<{
    to?: string;
    label: string;
    icon: React.ElementType;
    badge?: number;
    onClick?: () => void;
  }> = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/ask", label: "Ask My Brain", icon: Sparkles },
    { to: "/graph", label: "Your Brain", icon: Network },
    { to: "/library", label: "Content Library", icon: Folders, badge: totalContents },
    { to: "/review", label: "Weekly Review", icon: CalendarCheck },
    { to: "/notebooks", label: "Notebooks", icon: NotebookPen },
    { to: "/upload", label: "Upload", icon: Upload },
    { to: "/docs", label: "Documentation", icon: BookOpen },
    { to: "/faq", label: "FAQ", icon: CircleHelp },
  ];

  const planLabel =
    user?.plan === "pro"
      ? "Pro Workspace"
      : user?.plan === "premium"
        ? "Premium Workspace"
        : "Free Workspace";

  return (
    <motion.aside
      animate={{ width: isCollapsed ? 72 : 256 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      aria-label="Primary navigation"
      className={cn(
        "flex h-full shrink-0 flex-col justify-between border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        mobile && "w-full border-r-0",
      )}
    >
      {/* Upper Section */}
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
        {/* Brand */}
        <div
          className={cn(
            "flex items-center px-1 pt-1",
            isCollapsed ? "justify-center" : "justify-between",
          )}
        >
          <NavLink
            to="/dashboard"
            onClick={onNavigate}
            className="overflow-hidden rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo compact={isCollapsed} showWordmark={!isCollapsed} />
          </NavLink>
          {!mobile && !isCollapsed && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          )}
        </div>

        {!mobile && isCollapsed && (
          <div className="-mt-3 flex justify-center">
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Workspace Nav */}
        <nav className="flex flex-col gap-1" aria-label="Workspace views">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.to
              ? location.pathname === item.to ||
                location.pathname.startsWith(`${item.to}/`)
              : false;

            const classes = cn(
              "flex w-full items-center justify-between gap-2 rounded px-2.5 py-2 text-sm font-medium transition-colors duration-150",
              isActive
                ? "border border-border bg-surface-high text-foreground"
                : "border border-transparent text-muted-foreground hover:bg-surface-low hover:text-foreground",
              isCollapsed && "justify-center px-2",
            );

            const inner = (
              <>
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0",
                      isActive && "text-primary",
                    )}
                  />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!isCollapsed && typeof item.badge === "number" && (
                  <span className="inline-flex items-center justify-center rounded-full bg-surface-highest px-2 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
                    {item.badge.toLocaleString()}
                  </span>
                )}
              </>
            );

            const el = item.to ? (
              <NavLink
                key={item.label}
                to={item.to}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={classes}
              >
                {inner}
              </NavLink>
            ) : (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  item.onClick?.();
                  onNavigate?.();
                }}
                className={classes}
              >
                {inner}
              </button>
            );

            if (isCollapsed) {
              return (
                <Tooltip key={item.label}>
                  <TooltipTrigger asChild>{el}</TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              );
            }
            return el;
          })}
        </nav>

        {/* Pinned Folders */}
        {!isCollapsed && (
          <div className="flex flex-col gap-1 border-t border-sidebar-border pt-4">
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-xs font-medium text-muted-foreground">
                Folders
              </span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={onCreateFolder}
                    aria-label="Create folder"
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-surface-low hover:text-foreground"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">New folder</TooltipContent>
              </Tooltip>
            </div>

            {folders.length === 0 ? (
              <button
                type="button"
                onClick={onCreateFolder}
                className="flex items-center gap-2 rounded border border-dashed border-border px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Create folder
              </button>
            ) : (
              groupFolders(folders).map((group) => (
                <details key={group.key} open={group.key !== "archive" || group.folders.some((f) => f._id === activeFolderId)}>
                  <summary className="cursor-pointer rounded px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
                    {group.label}
                  </summary>
                  {group.folders.map((folder) => {
                const active =
                  location.pathname === "/library" && activeFolderId === folder._id;
                const colorClass = FOLDER_COLORS[folders.indexOf(folder) % FOLDER_COLORS.length];
                return (
                  <div
                    key={folder._id}
                    className={cn(
                      "group flex items-center justify-between gap-1 rounded px-2 py-1.5 text-sm transition-colors",
                      active
                        ? "bg-surface-high text-foreground"
                        : "text-muted-foreground hover:bg-surface-low hover:text-foreground",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/library?folder=${folder._id}`);
                        onNavigate?.();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <FolderIcon className={cn("h-3.5 w-3.5 shrink-0", colorClass)} />
                      <span className="truncate text-[13px]">{folder.name}</span>
                    </button>
                    <span className="pr-0.5 text-xs tabular-nums text-muted-foreground">
                      {folder.itemCount}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Folder options for ${folder.name}`}
                          className="inline-flex rounded p-0.5 opacity-0 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100 text-muted-foreground hover:bg-surface-high hover:text-foreground group-hover:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onRenameFolder(folder)}>
                          <Pencil className="mr-2 h-3.5 w-3.5" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onArchiveFolder(folder)}>
                          {folder.archivedAt ? (
                            <><ArchiveRestore className="mr-2 h-3.5 w-3.5" /> Move out of archive</>
                          ) : (
                            <><Archive className="mr-2 h-3.5 w-3.5" /> Archive</>
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onDeleteFolder(folder)}
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete folder
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
                </details>
              ))
            )}
          </div>
        )}
      </div>

      {/* Footer: Settings, Profile & User Card */}
      <div className="flex flex-col gap-1.5 border-t border-sidebar-border p-4">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-low hover:text-foreground",
            location.pathname === "/settings" && "bg-surface-high text-foreground",
            isCollapsed && "justify-center px-2",
          )}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" />
          {!isCollapsed && <span>Settings</span>}
        </NavLink>

        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={cn(
            "flex items-center gap-2.5 rounded px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-low hover:text-foreground",
            location.pathname === "/profile" && "bg-surface-high text-foreground",
            isCollapsed && "justify-center px-2",
          )}
        >
          <CircleUserRound className="h-[18px] w-[18px] shrink-0" />
          {!isCollapsed && <span>Profile</span>}
        </NavLink>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className={cn(
                "mt-1 flex w-full items-center justify-between gap-2 rounded border border-border bg-surface-low px-2.5 py-2 text-left transition-colors hover:bg-surface-container",
                isCollapsed && "justify-center px-1.5",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container text-xs font-medium text-primary-on-container">
                  {getInitials(user?.name, user?.email)}
                </span>
                {!isCollapsed && (
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">
                      {user?.name || "User"}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {planLabel}
                    </p>
                  </div>
                )}
              </div>
              {!isCollapsed && (
                <span
                  role="status"
                  aria-label="Workspace active"
                  className="inline-block h-2 w-2 shrink-0 rounded-full bg-success"
                />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align={isCollapsed ? "center" : "start"} className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium">{user?.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate("/settings")}>
              <Settings className="mr-2 h-4 w-4" /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate("/pricing")}>
              <CreditCard className="mr-2 h-4 w-4" /> Plans &amp; Billing
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                logout();
                navigate("/");
              }}
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </motion.aside>
  );
};
