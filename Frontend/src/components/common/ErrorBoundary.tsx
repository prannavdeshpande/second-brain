import React from "react";
import { Button } from "@/components/ui/button";

interface Props {
  children: React.ReactNode;
  /** A new value clears the error, for example the address of the page. */
  resetKey?: string;
}

/** Keeps a fault in one part from taking the rest with it. */
export class ErrorBoundary extends React.Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("This page failed:", error);
  }

  componentDidUpdate(before: Props) {
    if (this.state.error && before.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-prose space-y-4 px-5 py-16">
        <h1 className="text-3xl">This page could not be shown.</h1>
        <p className="text-muted-foreground">What you saved is safe. Loading the page again usually helps.</p>
        <p className="break-words font-mono text-sm text-subtle-foreground">{this.state.error.message}</p>
        <Button onClick={() => window.location.reload()}>Load it again</Button>
      </div>
    );
  }
}
