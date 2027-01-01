import React from "react";
import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { Button } from "@/components/ui/button";

const NotFound: React.FC = () => (
  <div className="min-h-screen">
    <PublicHeader />
    <main className="mx-auto w-full max-w-6xl space-y-5 px-5 pt-20 sm:px-8">
      <h1 className="text-3xl sm:text-quote">There is nothing at this address.</h1>
      <p className="max-w-prose text-lg text-muted-foreground">The link may be old, or a letter may be missing.</p>
      <Button asChild><Link to="/dashboard">Go to your library</Link></Button>
    </main>
  </div>
);

export default NotFound;
