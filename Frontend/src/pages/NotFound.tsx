import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Compass, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common/Logo";

const NotFound: React.FC = () => {
  return (
    <div className="flex min-h-screen flex-col bg-background bg-gradient-mesh">
      <header className="p-5 sm:p-6">
        <Link to="/" className="inline-flex w-fit">
          <Logo />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="surface-card max-w-md p-10 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
            <Compass className="h-7 w-7" />
          </div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
            Error 404
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Page not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The route you tried to open doesn&apos;t exist or has been moved.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <Link to="/">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Home
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="hero">
                <LayoutDashboard className="h-4 w-4" /> Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default NotFound;
