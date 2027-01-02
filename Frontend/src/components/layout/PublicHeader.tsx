import React from "react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/common/Logo";
import { ThemeSwitch } from "@/components/common/ThemeSwitch";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

/** The top of every page that can be seen without signing in. */
export const PublicHeader: React.FC = () => {
  const { isAuthenticated } = useAuth();
  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
      <Link to="/" className="rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"><Logo /></Link>
      <nav aria-label="Main" className="flex items-center gap-1">
        <ThemeSwitch />
        {/* Too wide for the smallest phones, where the footer has this link. */}
        <Button variant="ghost" className="hidden min-[400px]:inline-flex" asChild><Link to="/pricing">Pricing</Link></Button>
        {isAuthenticated ? (
          <Button variant="outline" asChild><Link to="/dashboard">Open the app</Link></Button>
        ) : (
          <Button variant="outline" asChild><Link to="/login">Sign in</Link></Button>
        )}
      </nav>
    </header>
  );
};
