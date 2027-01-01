import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageState } from "@/components/common/PageState";
import { ThemeChoice } from "@/components/common/ThemeSwitch";
import { LanguageSelect } from "@/components/LanguageSelect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { authApi, billingApi, triggerBrowserDownload, userApi } from "@/lib/api";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const TABS = [["general", "General"], ["security", "Sign-in"], ["plan", "Plan and usage"], ["data", "Your data"]];
// Names used by older links.
const OLD: Record<string, string> = { account: "general", overview: "plan", billing: "plan", activity: "data" };

const DONE: Record<string, string> = {
  add_content: "Saved", edit_content: "Changed", delete_content: "Deleted", share_content: "Shared", favorite_content: "Added to favorites",
};

/** Runs something, says how it went, and tells whether it is still running. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await work();
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That didn't work. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section aria-label={title} className="grid gap-4 border-t border-border py-8 first:border-0 first:pt-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-10">
    <div className="space-y-1">
      <h2 className="text-lg">{title}</h2>
      {hint && <p className="max-w-[40ch] text-muted-foreground">{hint}</p>}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);

const Field: React.FC<React.ComponentProps<typeof Input> & { id: string; label: string }> = ({ label, ...input }) => (
  <div className="space-y-2">
    <Label htmlFor={input.id}>{label}</Label>
    <Input {...input} />
  </div>
);

const General: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const saving = useAction();
  const language = useAction();
  useEffect(() => setName(user?.name ?? ""), [user?.name]);
  const save = async (changes: Parameters<typeof userApi.updateProfile>[0]) => {
    await userApi.updateProfile(changes);
    await refreshProfile();
  };
  return (
    <>
      <Section title="Theme"><ThemeChoice /></Section>
      <Section title="Your name" hint="Shown to people you share something with.">
        <form
          className="max-w-md space-y-4"
          onSubmit={(e) => { e.preventDefault(); void saving.run(() => save({ name: name.trim() }), "Name saved"); }}
        >
          <Field id="name" label="Name" value={name} maxLength={100} required onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="outline" disabled={saving.busy || !name.trim() || name.trim() === user?.name}>Save name</Button>
        </form>
      </Section>
      <Section title="Language of answers" hint="For AI answers and new summaries. You can ask in any language.">
        <Label htmlFor="answer-language" className="sr-only">Answer in</Label>
        <LanguageSelect
          id="answer-language"
          className="block h-10 w-full max-w-md"
          value={user?.language ?? ""}
          automatic="The language I ask in"
          disabled={language.busy}
          onChange={(code) => void language.run(() => save({ language: code || null }), "Language saved")}
        />
      </Section>
    </>
  );
};

const Security: React.FC = () => {
  const { user, acceptToken, logoutAll } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [asking, setAsking] = useState(false);
  const password = useAction();
  const everywhere = useAction();
  const has = Boolean(user?.hasPassword);
  const tooLong = new TextEncoder().encode(next).length > 72;

  const change = async () => {
    const ok = await password.run(async () => {
      const { token } = await authApi.changePassword(has ? { currentPassword: current, newPassword: next } : { newPassword: next });
      await acceptToken(token);
    }, has ? "Password changed. Other devices are signed out." : "Password added");
    if (ok) { setCurrent(""); setNext(""); }
  };

  return (
    <>
      <Section title="Email"><p className="break-words">{user?.email}</p>
        {Boolean(user?.providers?.length) && <p className="capitalize text-muted-foreground">Also signs in with {user?.providers?.join(" and ")}</p>}
      </Section>
      <Section title={has ? "Password" : "Add a password"} hint={has ? "Changing it signs out your other devices." : "So you can also sign in with your email address."}>
        <form className="max-w-md space-y-4" onSubmit={(e) => { e.preventDefault(); void change(); }}>
          {has && <Field id="current-password" label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />}
          <Field id="new-password" label="New password" type="password" autoComplete="new-password" minLength={8} required aria-describedby="password-rule" value={next} onChange={(e) => setNext(e.target.value)} />
          <p id="password-rule" className={cn("text-sm", tooLong ? "text-destructive" : "text-muted-foreground")}>{tooLong ? "This is too long. Use at most 72 characters." : "At least 8 characters."}</p>
          <Button type="submit" variant="outline" disabled={password.busy || tooLong}>
            {password.busy && <Loader2 className="h-4 w-4 animate-spin" />} {has ? "Change password" : "Add password"}
          </Button>
        </form>
      </Section>
      <Section title="Devices" hint="If you lost a device or used a shared computer.">
        <Button variant="outline" onClick={() => setAsking(true)}>Sign out everywhere</Button>
      </Section>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Sign out everywhere?"
        description="Every device is signed out at once, including this one."
        confirmLabel="Sign out everywhere"
        loading={everywhere.busy}
        onConfirm={() => void everywhere.run(async () => { await logoutAll(); navigate("/login", { replace: true }); })}
      />
    </>
  );
};

const Plan: React.FC = () => {
  const { user } = useAuth();
  const portal = useAction();
  const stats = useQuery({ queryKey: ["user-stats"], queryFn: async () => (await userApi.stats()).data });
  const plan = user?.plan ?? "free";
  const limit = user?.contentLimit;
  const used = stats.data?.totalContents ?? 0;
  const { subscription } = user ?? {};
  return (
    <>
      <Section title="Your plan">
        <p className="text-2xl font-semibold capitalize">{plan}</p>
        {subscription?.currentPeriodEnd && <p className="text-muted-foreground">Renews {formatDate(subscription.currentPeriodEnd)}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to="/pricing">{plan === "free" ? "See plans" : "Compare plans"}</Link></Button>
          {subscription && plan !== "free" && (
            <Button
              variant="outline"
              disabled={portal.busy}
              onClick={() => void portal.run(async () => {
                window.location.href = (await billingApi.customerPortal(`${window.location.origin}/settings?tab=plan`)).url;
              })}
            >
              Invoices and payment
            </Button>
          )}
        </div>
      </Section>
      <Section title="What you use">
        {stats.isError ? <PageState error={stats.error} onRetry={() => void stats.refetch()} /> : !stats.data ? <PageState /> : (
          <div className="max-w-md space-y-5">
            <div className="space-y-2">
              <p><strong className="font-semibold tabular-nums">{used}</strong> {limit ? `of ${limit} items` : `item${used === 1 ? "" : "s"}`}</p>
              {limit && (
                <div role="progressbar" aria-label="Items used" aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} className="h-2 overflow-hidden rounded-full bg-hover">
                  <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
                </div>
              )}
            </div>
            <p className="text-muted-foreground">{formatBytes(stats.data.storageBytes)} of uploaded files</p>
          </div>
        )}
      </Section>
    </>
  );
};

const Data: React.FC = () => {
  const { user, logout } = useAuth();
  const exporting = useAction();
  const deleting = useAction();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const activity = useQuery({ queryKey: ["user-activity"], queryFn: async () => (await userApi.activity()).data });
  const remove = () => deleting.run(async () => {
    await userApi.deleteAccount(user?.hasPassword ? password : undefined);
    logout();
    // A full load, so nothing of the account stays in memory.
    window.location.assign("/");
  });
  return (
    <>
      <Section title="Take it with you" hint="Details, highlights, summaries, notebooks and chats in one file. Download uploaded files from each item.">
        <Button
          variant="outline"
          disabled={exporting.busy}
          onClick={() => void exporting.run(async () => {
            const { blob, filename } = await userApi.exportData();
            triggerBrowserDownload(blob, filename || "second-brain-export.json");
          })}
        >
          {exporting.busy && <Loader2 className="h-4 w-4 animate-spin" />} Export my data
        </Button>
      </Section>
      <Section title="What happened lately">
        {activity.isError ? <PageState error={activity.error} onRetry={() => void activity.refetch()} /> : !activity.data ? <PageState /> : !activity.data.length ? (
          <p className="text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {activity.data.map((entry) => (
              <li key={entry._id} className="flex items-baseline gap-3 py-2.5">
                <span className="min-w-0 flex-1 truncate"><span className="text-muted-foreground">{DONE[entry.action] ?? "Changed"}</span> {entry.title || "an item"}</span>
                <span className="shrink-0 text-sm text-subtle-foreground">{formatRelativeTime(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Delete your account" hint="Everything you saved is removed for good, and any plan is cancelled.">
        <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => { setPassword(""); setOpen(true); }}>Delete my account</Button>
      </Section>
      <Dialog open={open} onOpenChange={(now) => !deleting.busy && setOpen(now)}>
        <DialogContent>
          <form onSubmit={(e) => { e.preventDefault(); void remove(); }} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>Your items, highlights, notebooks and chats are removed for good. This can&apos;t be undone.</DialogDescription>
            </DialogHeader>
            {user?.hasPassword && <Field id="delete-password" label="Your password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" disabled={deleting.busy} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={deleting.busy}>{deleting.busy && <Loader2 className="h-4 w-4 animate-spin" />} Delete everything</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

const PAGES: Record<string, React.FC> = { general: General, security: Security, plan: Plan, data: Data };

const Settings: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const { refreshProfile } = useAuth();
  const asked = params.get("tab") ?? "general";
  const tab = OLD[asked] ?? (PAGES[asked] ? asked : "general");
  const [paid] = useState(params.get("checkout") === "success");
  const Page = PAGES[tab];

  // Stripe tells the server a few seconds after it sends the person back here.
  useEffect(() => {
    if (!paid) return;
    setParams({ tab: "plan" }, { replace: true });
    let left = 5;
    const timer = window.setInterval(() => {
      void refreshProfile();
      left -= 1;
      if (!left) window.clearInterval(timer);
    }, 2500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <h1 className="text-3xl">Settings</h1>
      <nav aria-label="Settings" className="-mx-4 flex gap-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0">
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            to={`/settings?tab=${id}`}
            replace
            aria-current={tab === id ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              tab === id ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {paid && <p role="status" className="rounded-lg border border-border bg-card p-4">Thank you. Your plan changes here within a few seconds.</p>}
      <div><Page key={tab} /></div>
      <p className="text-sm text-subtle-foreground">This version was built on {new Date(__BUILT_AT__).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.</p>
    </div>
  );
};

export default Settings;
