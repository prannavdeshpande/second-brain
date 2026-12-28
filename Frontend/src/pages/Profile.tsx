import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  CreditCard,
  HardDrive,
  Library,
  Settings,
  Share2,
  Star,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { userApi } from "@/lib/api";
import { formatBytes, formatDate, getInitials } from "@/lib/format";

const Profile: React.FC = () => {
  const { user } = useAuth();

  const statsQuery = useQuery({
    queryKey: ["user-stats"],
    queryFn: async () => (await userApi.stats()).data,
  });

  const stats = statsQuery.data;
  const activePlan = user?.plan || "free";

  return (
    <div className="flex flex-col gap-6 pb-10">
      {/* Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[28px] font-semibold leading-[34px] tracking-[-0.4px] text-foreground">
            Profile
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your workspace identity, library overview, and connected sign-in methods.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/pricing">
            <Button variant="outline" size="sm">
              <CreditCard className="h-4 w-4" /> Plans
            </Button>
          </Link>
          <Link to="/settings?tab=account">
            <Button variant="hero" size="sm">
              <Settings className="h-4 w-4" /> Edit Profile
            </Button>
          </Link>
        </div>
      </section>

      {/* Identity Card */}
      <section className="flex flex-col items-start justify-between gap-5 rounded-lg border border-border bg-surface-low p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <Avatar className="h-16 w-16 border border-border">
            {user?.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
            <AvatarFallback className="bg-primary-container text-xl font-semibold text-primary-on-container">
              {getInitials(user?.name, user?.email)}
            </AvatarFallback>
          </Avatar>
          <div>
            <h2 className="font-headline text-xl font-semibold text-foreground">
              {user?.name || "User"}
            </h2>
            <p className="text-sm text-muted-foreground">{user?.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge className="bg-primary-container capitalize text-primary-on-container">
                {activePlan} plan
              </Badge>
              {user?.providers?.map((provider) => (
                <Badge key={provider} variant="outline" className="text-[11px] capitalize">
                  {provider} linked
                </Badge>
              ))}
            </div>
          </div>
        </div>
        {user?.createdAt && (
          <p className="text-xs text-muted-foreground">
            Member since {formatDate(user.createdAt)}
          </p>
        )}
      </section>

      {/* Unified Telemetry Strip */}
      <section className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-low sm:grid-cols-4 sm:divide-y-0">
        {[
          { label: "Total Items", value: stats?.totalContents, icon: Library },
          { label: "Favorites", value: stats?.favorites, icon: Star },
          { label: "Shared", value: stats?.shared, icon: Share2 },
          { label: "Storage Used", value: stats ? formatBytes(stats.storageBytes) : null, icon: HardDrive },
        ].map((metric) => (
          <div key={metric.label} className="flex flex-col gap-1.5 p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{metric.label}</span>
              <metric.icon className="h-4 w-4 text-primary" />
            </div>
            {statsQuery.isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <p className="font-headline text-2xl font-semibold tabular-nums text-foreground">
                {metric.value ?? 0}
              </p>
            )}
          </div>
        ))}
      </section>

      {/* Content Breakdown */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-border bg-surface-low">
          <header className="border-b border-border px-5 py-3.5">
            <h3 className="text-sm font-semibold text-foreground">Top content types</h3>
          </header>
          <div className="divide-y divide-border">
            {!stats || stats.types.length === 0 ? (
              <p className="px-5 py-6 text-xs text-muted-foreground">No content indexed yet.</p>
            ) : (
              stats.types.map((row) => (
                <div key={row.name} className="flex items-center justify-between px-5 py-3 text-sm">
                  <span className="font-mono text-xs uppercase text-foreground">{row.name}</span>
                  <Badge variant="secondary" className="tabular-nums">{row.count}</Badge>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-border bg-surface-low">
          <header className="border-b border-border px-5 py-3.5">
            <h3 className="text-sm font-semibold text-foreground">Most used tags</h3>
          </header>
          <div className="p-5">
            {!stats || stats.tags.length === 0 ? (
              <p className="text-xs text-muted-foreground">No tags assigned yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stats.tags.map((tag) => (
                  <Link
                    key={tag.name}
                    to={`/library?tag=${encodeURIComponent(tag.name)}`}
                    className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-container px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
                  >
                    <span>#{tag.name}</span>
                    <span className="tabular-nums opacity-75">{tag.count}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Profile;
