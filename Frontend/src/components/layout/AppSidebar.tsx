import React from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Folder as FolderIcon,
  FolderPlus,
  LayoutDashboard,
  Library,
  LogOut,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
import { getInitials } from "@/lib/format";
import type { Folder } from "@/types/api";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/library", label: "Content Library", icon: Library },
  { to: "/ask", label: "Ask My Brain", icon: Sparkles },
  { to: "/graph", label: "Knowledge Graph", icon: Network },
  { to: "/settings", label: "Settings", icon: Settings },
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
  onNavigate,
  mobile = false,
}) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isCollapsed = mobile ? false : collapsed;
  const activeFolderId = new URLSearchParams(location.search).get("folder");

  const limit = user?.contentLimit ?? null;
  const quotaPct = limit ? Math.min(100, Math.round((totalContents / limit) * 100)) : 0;

  return (
    <motion.aside
      animate={{ width: isCollapsed ? 76 : 260 }}
      transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        mobile && "w-full border-r-0",
      )}
    >
      {/* Brand header */}
      <div className={cn("flex h-16 items-center border-b border-sidebar-border px-4", isCollapsed ? "justify-center" : "justify-between")}>
        <NavLink to="/dashboard" onClick={onNavigate} className="overflow-hidden">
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

      {/* Expand button when collapsed */}
      {!mobile && isCollapsed && (
        <div className="flex justify-center pt-2">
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

      {/* Primary CTA */}
      <div className="p-3">
        {isCollapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="hero" size="icon" className="w-full" onClick={onOpenAdd} aria-label="Add content">
                <Plus className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Add content</TooltipContent>
          </Tooltip>
        ) : (
          <Button variant="hero" className="w-full justify-center" onClick={onOpenAdd}>
            <Plus className="h-4 w-4" />
            Add Content
          </Button>
        )}
      </div>

      {/* Primary navigation */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
            const isActive = location.pathname === to || (to === "/library" && location.pathname.startsWith("/library"));
            const linkEl = (
              <NavLink
                key={to}
                to={to}
                onClick={onNavigate}
                className={cn(
                  "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/14 text-primary"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  isCollapsed && "justify-center px-2",
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId={mobile ? "sidebar-active-mobile" : "sidebar-active"}
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-gradient-primary"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                {!isCollapsed && <span className="truncate">{label}</span>}
              </NavLink>
            );

            if (isCollapsed) {
              return (
                <Tooltip key={to}>
                  <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                  <TooltipContent side="right">{label}</TooltipContent>
                </Tooltip>
              );
            }
            return linkEl;
          })}
        </nav>

        {/* Folders section */}
        {!isCollapsed && (
          <div className="mt-6">
            <div className="mb-1.5 flex items-center justify-between px-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Folders
              </span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={onCreateFolder}
                    aria-label="Create folder"
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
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
                className="mx-1 flex w-[calc(100%-0.5rem)] items-center gap-2 rounded-lg border border-dashed border-sidebar-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Create your first folder
              </button>
            ) : (
              <div className="space-y-0.5">
                {folders.map((folder) => {
                  const active = location.pathname === "/library" && activeFolderId === folder._id;
                  return (
                    <div
                      key={folder._id}
                      className={cn(
                        "group flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-primary/14 text-primary"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/library?folder=${folder._id}`);
                          onNavigate?.();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 pl-1 text-left"
                      >
                        <FolderIcon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                        <span className="truncate text-[13px]">{folder.name}</span>
                      </button>
                      <span className="pr-1 text-[11px] tabular-nums text-muted-foreground group-hover:hidden">
                        {folder.itemCount}
                      </span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Folder options for ${folder.name}`}
                            className="hidden rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground group-hover:inline-flex"
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => onRenameFolder(folder)}>
                            <Pencil className="mr-2 h-3.5 w-3.5" /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onDeleteFolder(folder)}
                            className="text-destructive focus:bg-destructive/15 focus:text-destructive"
                          >
                            <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete folder
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quota + User profile footer */}
      <div className="space-y-3 border-t border-sidebar-border p-3">
        {!isCollapsed && user && limit !== null && (
          <div className="rounded-xl border border-sidebar-border bg-secondary/40 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium capitalize text-foreground">{user.plan} plan</span>
              <span className="tabular-nums text-muted-foreground">
                {totalContents} / {limit}
              </span>
            </div>
            <Progress value={quotaPct} className="h-1.5" />
            <button
              type="button"
              onClick={() => {
                navigate("/pricing");
                onNavigate?.();
              }}
              className="mt-2 text-[11px] font-medium text-primary hover:underline"
            >
              Upgrade for unlimited items →
            </button>
          </div>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-sidebar-accent",
                isCollapsed && "justify-center",
              )}
            >
              <Avatar className="h-8 w-8 shrink-0 border border-primary/30">
                {user?.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
                <AvatarFallback className="bg-gradient-primary text-xs font-semibold text-white">
                  {getInitials(user?.name, user?.email)}
                </AvatarFallback>
              </Avatar>
              {!isCollapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{user?.name || "User"}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
                </div>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align={isCollapsed ? "center" : "start"} className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-0.5">
                <p className="truncate text-sm font-medium">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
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
              className="text-destructive focus:bg-destructive/15 focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </motion.aside>
  );
};
