import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  HardDrive,
  Library,
  Loader2,
  LogOut,
  Plus,
  Share2,
  Shield,
  Star,
  Trash2,
  User,
} from "lucide-react";
import { LanguageSelect } from "@/components/LanguageSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
import { authApi, billingApi, triggerBrowserDownload, userApi } from "@/lib/api";
import { formatBytes, formatDate, formatRelativeTime, getInitials } from "@/lib/format";
import type { ActivityAction } from "@/types/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ACTION_META: Record<ActivityAction, { label: string; icon: React.ElementType; color: string }> = {
  add_content: { label: "Added", icon: Plus, color: "text-emerald-400 bg-emerald-500/12" },
  edit_content: { label: "Edited", icon: Edit3, color: "text-primary bg-surface-high" },
  delete_content: { label: "Deleted", icon: Trash2, color: "text-rose-400 bg-rose-500/12" },
  share_content: { label: "Shared", icon: Share2, color: "text-cyan-400 bg-cyan-500/12" },
  favorite_content: { label: "Favorited", icon: Star, color: "text-amber-400 bg-amber-500/12" },
};

const PLAN_PRICES: Record<string, string> = {
  free: "$0",
  premium: "$29",
  pro: "$99",
};

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user, refreshProfile, acceptToken, logout, logoutAll } = useAuth();

  const initialTab = searchParams.get("tab") || "overview";
  const [tab, setTab] = useState(
    ["overview", "account", "activity", "billing"].includes(initialTab) ? initialTab : "overview",
  );
  const [checkoutBanner, setCheckoutBanner] = useState(searchParams.get("checkout") === "success");

  // Profile form
  const [displayName, setDisplayName] = useState(user?.name || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [savingLanguage, setSavingLanguage] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Billing & export
  const [openingPortal, setOpeningPortal] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Destructive confirmations
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [logoutAllBusy, setLogoutAllBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    setDisplayName(user?.name || "");
  }, [user?.name]);

  // Re-poll profile after Stripe Checkout return (webhook may arrive shortly after redirect)
  useEffect(() => {
    if (searchParams.get("checkout") !== "success") return;
    setCheckoutBanner(true);
    let attempts = 0;
    const poll = window.setInterval(async () => {
      attempts += 1;
      await refreshProfile();
      if (attempts >= 5) {
        window.clearInterval(poll);
      }
    }, 2500);
    // Clean URL param without dropping banner immediately
    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    setSearchParams(next, { replace: true });
    return () => window.clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const activityQuery = useQuery({
    queryKey: ["user-activity"],
    queryFn: async () => (await userApi.activity()).data,
  });

  const stats = statsQuery.data;
  const activities = activityQuery.data ?? [];
  const hasPassword = Boolean(user?.hasPassword);

  const handleLanguage = async (language: string) => {
    setSavingLanguage(true);
    try {
      await userApi.updateProfile({ language: language || null });
      await refreshProfile();
      toast.success("Language saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the language.");
    } finally {
      setSavingLanguage(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      toast.error("Name cannot be empty");
      return;
    }
    setSavingProfile(true);
    try {
      await userApi.updateProfile({ name: trimmed });
      await refreshProfile();
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      toast.error("Password must be at most 72 bytes.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const payload = hasPassword
        ? { currentPassword, newPassword }
        : { newPassword };
      const res = await authApi.changePassword(payload);
      await acceptToken(res.token);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      toast.success(
        hasPassword
          ? "Password updated. Other sessions have been signed out."
          : "Password added. You can now sign in with email or OAuth.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleOpenPortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await billingApi.customerPortal(`${window.location.origin}/settings?tab=billing`);
      window.location.href = res.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Billing portal is not available.");
    } finally {
      setOpeningPortal(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await userApi.exportData();
      triggerBrowserDownload(blob, filename || "second-brain-export.json");
      toast.success("Export downloaded (metadata JSON)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleLogoutAll = async () => {
    setLogoutAllBusy(true);
    try {
      await logoutAll();
      toast.success("Signed out from all devices");
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke sessions.");
    } finally {
      setLogoutAllBusy(false);
      setLogoutAllOpen(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (hasPassword && !deletePassword) {
      toast.error("Please enter your password to confirm deletion.");
      return;
    }
    setDeleteBusy(true);
    try {
      await userApi.deleteAccount(hasPassword ? deletePassword : undefined);
      queryClient.clear();
      logout();
      toast.success("Your account has been permanently deleted");
      navigate("/", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete account.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const activePlan = user?.plan || "free";

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your profile, security, activity log, subscription, and data.
        </p>
      </div>

      {checkoutBanner && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Checkout completed</p>
            <p className="text-xs text-emerald-200/80">
              Your plan updates automatically once Stripe confirms the webhook (usually a few seconds).
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setCheckoutBanner(false)}>
            Dismiss
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile Summary Card */}
        <Card className="h-fit border-border/80 bg-card/85 shadow-medium lg:col-span-3">
          <CardContent className="flex flex-col items-center p-6 text-center">
            <Avatar className="h-20 w-20 border-2 border-primary/40">
              {user?.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
              <AvatarFallback className="bg-primary-container text-2xl font-semibold text-primary-on-container">
                {getInitials(user?.name, user?.email)}
              </AvatarFallback>
            </Avatar>
            <h2 className="mt-4 text-lg font-bold text-foreground">{user?.name || "User"}</h2>
            <p className="mt-0.5 break-all text-xs text-muted-foreground">{user?.email}</p>
            <Badge className="mt-3 bg-primary-container capitalize text-primary-on-container">
              {activePlan} plan
            </Badge>
            {user?.providers && user.providers.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {user.providers.map((p) => (
                  <Badge key={p} variant="outline" className="text-[10px] capitalize">
                    {p} linked
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Tabbed Content */}
        <div className="lg:col-span-9">
          <Tabs value={tab} onValueChange={setTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 gap-1 bg-secondary/60 p-1 sm:grid-cols-4 h-auto">
              <TabsTrigger value="overview" className="gap-1.5 text-xs sm:text-sm">
                <User className="h-3.5 w-3.5" /> Overview
              </TabsTrigger>
              <TabsTrigger value="account" className="gap-1.5 text-xs sm:text-sm">
                <Shield className="h-3.5 w-3.5" /> Account
              </TabsTrigger>
              <TabsTrigger value="activity" className="gap-1.5 text-xs sm:text-sm">
                <Activity className="h-3.5 w-3.5" /> Activity
              </TabsTrigger>
              <TabsTrigger value="billing" className="gap-1.5 text-xs sm:text-sm">
                <CreditCard className="h-3.5 w-3.5" /> Billing &amp; Data
              </TabsTrigger>
            </TabsList>

            {/* OVERVIEW TAB */}
            <TabsContent value="overview" className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  { label: "Total Items", value: stats?.totalContents, icon: Library },
                  { label: "Favorites", value: stats?.favorites, icon: Star },
                  { label: "Shared", value: stats?.shared, icon: Share2 },
                  { label: "Storage", value: stats ? formatBytes(stats.storageBytes) : null, icon: HardDrive },
                ].map((stat) => (
                  <Card key={stat.label} className="border-border/80 bg-card/85">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-xs font-medium text-muted-foreground">
                        {stat.label}
                      </CardTitle>
                      <stat.icon className="h-4 w-4 text-primary" />
                    </CardHeader>
                    <CardContent>
                      {statsQuery.isLoading ? (
                        <Skeleton className="h-7 w-14" />
                      ) : (
                        <p className="text-2xl font-bold tabular-nums">{stat.value ?? 0}</p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <Card className="border-border/80 bg-card/85">
                  <CardHeader>
                    <CardTitle className="text-base">Top Content Types</CardTitle>
                    <CardDescription>Distribution across your library</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {!stats || stats.types.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No content added yet.</p>
                    ) : (
                      stats.types.map((row) => (
                        <div key={row.name} className="flex items-center justify-between text-sm">
                          <span className="font-mono text-xs uppercase text-foreground/90">{row.name}</span>
                          <Badge variant="secondary" className="tabular-nums">{row.count}</Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card className="border-border/80 bg-card/85">
                  <CardHeader>
                    <CardTitle className="text-base">Popular Tags</CardTitle>
                    <CardDescription>Click a tag to filter your library</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {!stats || stats.tags.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No tags created yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {stats.tags.map((tag) => (
                          <Link
                            key={tag.name}
                            to={`/library?tag=${encodeURIComponent(tag.name)}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/40 px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                          >
                            <span>#{tag.name}</span>
                            <span className="tabular-nums text-[10px] opacity-75">{tag.count}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* ACCOUNT & SECURITY TAB */}
            <TabsContent value="account" className="mt-5 space-y-5">
              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="text-base">Profile details</CardTitle>
                  <CardDescription>Update how your name appears across Second Brain.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="settings-name">Display name</Label>
                      <Input
                        id="settings-name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        maxLength={100}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="settings-email">Email</Label>
                      <Input id="settings-email" value={user?.email || ""} disabled />
                    </div>
                    <Button type="submit" variant="hero" disabled={savingProfile}>
                      {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save profile
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="text-base">Answer language</CardTitle>
                  <CardDescription>For AI answers and new summaries. You can always ask in any language.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Label htmlFor="answer-language">Answer in</Label>
                  <LanguageSelect
                    id="answer-language"
                    className="block w-full max-w-sm"
                    value={user?.language ?? ""}
                    automatic="The language I ask in"
                    disabled={savingLanguage}
                    onChange={(language) => void handleLanguage(language)}
                  />
                </CardContent>
              </Card>

              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="text-base">
                    {hasPassword ? "Change password" : "Set a password"}
                  </CardTitle>
                  <CardDescription>
                    {hasPassword
                      ? "Updating your password signs out all other sessions automatically."
                      : "Your account currently signs in with single sign-on. Add a password so you can also sign in with email."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleChangePassword} className="space-y-4">
                    {hasPassword && (
                      <div className="space-y-2">
                        <Label htmlFor="current-password">Current password</Label>
                        <Input
                          id="current-password"
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          required
                        />
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="new-password">New password (min. 8 chars)</Label>
                        <Input
                          id="new-password"
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="confirm-new-password">Confirm new password</Label>
                        <Input
                          id="confirm-new-password"
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <Button type="submit" variant="outline" disabled={savingPassword}>
                      {savingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
                      {hasPassword ? "Update password" : "Add password"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="text-base">Active sessions</CardTitle>
                  <CardDescription>
                    Revoke every existing token across browsers and devices.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button variant="outline" onClick={() => setLogoutAllOpen(true)}>
                    <LogOut className="h-4 w-4" />
                    Sign out everywhere
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ACTIVITY TAB */}
            <TabsContent value="activity" className="mt-5">
              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="text-base">Recent activity</CardTitle>
                  <CardDescription>Latest 20 actions on your account</CardDescription>
                </CardHeader>
                <CardContent>
                  {activityQuery.isLoading ? (
                    <div className="space-y-2.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-12 rounded-lg" />
                      ))}
                    </div>
                  ) : activities.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                      No activity recorded yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border/70">
                      {activities.map((entry) => {
                        const meta = ACTION_META[entry.action] || ACTION_META.edit_content;
                        const Icon = meta.icon;
                        return (
                          <li key={entry._id} className="flex items-center justify-between gap-3 py-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", meta.color)}>
                                <Icon className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm">
                                  <span className="font-medium text-foreground">{meta.label}</span>{" "}
                                  <span className="text-muted-foreground">{entry.title || "an item"}</span>
                                </p>
                                <p className="text-xs text-muted-foreground/80">
                                  {formatDate(entry.createdAt)}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {formatRelativeTime(entry.createdAt)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* BILLING & DATA TAB */}
            <TabsContent value="billing" className="mt-5 space-y-5">
              <Card className="border-border/80 bg-card/85">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CreditCard className="h-4 w-4 text-primary" />
                    Subscription
                  </CardTitle>
                  <CardDescription>Manage your Second Brain plan and invoices via Stripe.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-secondary/40 p-4">
                    <div>
                      <p className="text-base font-semibold capitalize">{activePlan} Plan</p>
                      <p className="text-xs text-muted-foreground">
                        {user?.contentLimit === null
                          ? "Unlimited indexed items"
                          : `Up to ${user?.contentLimit ?? 50} indexed items`}
                        {user?.subscription?.currentPeriodEnd
                          ? ` · Renews ${formatDate(user.subscription.currentPeriodEnd)}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold">{PLAN_PRICES[activePlan] || "$0"}</p>
                      <p className="text-xs text-muted-foreground">
                        {user?.subscription?.status || "active"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Link to="/pricing">
                      <Button variant="hero">
                        {activePlan === "free" ? "Upgrade Plan" : "Compare Plans"}
                      </Button>
                    </Link>
                    {user?.subscription && activePlan !== "free" && (
                      <Button variant="outline" disabled={openingPortal} onClick={handleOpenPortal}>
                        {openingPortal ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ExternalLink className="h-4 w-4" />
                        )}
                        Manage in Stripe
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-destructive/40 bg-card/85">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base text-destructive">
                    <Shield className="h-4 w-4" />
                    Data export &amp; Danger Zone
                  </CardTitle>
                  <CardDescription>
                    Export includes your folders, activity, and content metadata (uploaded binary files are not bundled in JSON).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Button variant="outline" className="w-full justify-start sm:w-auto" disabled={exporting} onClick={handleExport}>
                    {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    Export metadata JSON
                  </Button>
                  <Separator />
                  <Button
                    variant="destructive"
                    className="w-full justify-start sm:w-auto"
                    onClick={() => {
                      setDeletePassword("");
                      setDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete account permanently
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Logout everywhere confirm */}
      <ConfirmDialog
        open={logoutAllOpen}
        onOpenChange={setLogoutAllOpen}
        title="Sign out from all devices?"
        description="Every active token across browsers and devices will stop working immediately, including this one."
        confirmLabel="Sign out everywhere"
        destructive
        loading={logoutAllBusy}
        onConfirm={handleLogoutAll}
      />

      {/* Permanent Account Delete Dialog */}
      <AlertDialog open={deleteOpen} onOpenChange={(next) => !deleteBusy && setDeleteOpen(next)}>
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes your profile, folders, activity log, indexed content, and cancels any active Stripe subscription. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {hasPassword && (
            <div className="space-y-2 py-2">
              <Label htmlFor="delete-confirm-password">Password</Label>
              <Input
                id="delete-confirm-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password to confirm"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                required
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteBusy}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteAccount();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Settings;
