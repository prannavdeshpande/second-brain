import React, { useState } from "react";
import { Globe, Loader2, Share2, UserMinus, UserPlus, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { contentApi } from "@/lib/api";
import type { ContentItem } from "@/types/api";
import { toast } from "sonner";

interface ShareContentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: ContentItem | null;
  onUpdated: (item: ContentItem) => void;
}

export const ShareContentDialog: React.FC<ShareContentDialogProps> = ({
  open,
  onOpenChange,
  item,
  onUpdated,
}) => {
  const [email, setEmail] = useState("");
  const [sharing, setSharing] = useState(false);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const sharedWith = item.sharedWith || [];

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setSharing(true);
    setError(null);
    try {
      const res = await contentApi.share(item._id, trimmed);
      toast.success(`Shared with ${trimmed}`);
      setEmail("");
      onUpdated(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share this item.");
    } finally {
      setSharing(false);
    }
  };

  const handleUnshare = async (userId: string) => {
    setRemovingId(userId);
    try {
      const res = await contentApi.unshare(item._id, userId);
      toast.success("Access revoked");
      onUpdated(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove user.");
    } finally {
      setRemovingId(null);
    }
  };

  const handleTogglePublic = async (checked: boolean) => {
    setTogglingPublic(true);
    try {
      const res = await contentApi.update(item._id, { isPublic: checked });
      toast.success(checked ? "Item is now public" : "Item is now private");
      onUpdated(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update visibility.");
    } finally {
      setTogglingPublic(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-primary" />
            Share content
          </DialogTitle>
          <DialogDescription className="truncate">
            {item.title}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Invite by email */}
          <form onSubmit={handleShare} className="space-y-2.5">
            <Label htmlFor="share-email">Share with an existing user</Label>
            <div className="flex gap-2">
              <Input
                id="share-email"
                type="email"
                placeholder="colleague@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <Button type="submit" variant="hero" disabled={sharing} className="shrink-0">
                {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Invite
              </Button>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </form>

          <Separator />

          {/* Public toggle */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-secondary/40 p-3.5">
            <div className="flex items-start gap-2.5">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-sm font-medium">Public visibility</p>
                <p className="text-xs text-muted-foreground">
                  Allow signed-in users to discover this item in the Public feed once indexed.
                </p>
              </div>
            </div>
            <Switch
              checked={Boolean(item.isPublic)}
              disabled={togglingPublic}
              onCheckedChange={handleTogglePublic}
              aria-label="Toggle public visibility"
            />
          </div>

          {/* Shared with list */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              Shared with ({sharedWith.length})
            </div>
            {sharedWith.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                Only you have direct access right now.
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {sharedWith.map((userId) => (
                  <div
                    key={userId}
                    className="flex items-center justify-between rounded-lg border border-border/80 bg-secondary/30 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-mono text-muted-foreground" title={userId}>
                      User · {userId.slice(-8)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={removingId === userId}
                      className="h-7 px-2 text-destructive hover:bg-destructive/15 hover:text-destructive"
                      onClick={() => handleUnshare(userId)}
                    >
                      {removingId === userId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserMinus className="h-3.5 w-3.5" />
                      )}
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {sharedWith.length > 0 && (
              <p className="text-[11px] text-muted-foreground/80">
                Note: The API currently returns collaborator IDs rather than display names on content items.
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
