import React, { useEffect, useState } from "react";
import { FolderPlus, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { foldersApi } from "@/lib/api";
import type { Folder } from "@/types/api";
import { toast } from "sonner";

interface FolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder?: Folder | null;
  onSuccess: (folder: Folder) => void;
}

export const FolderDialog: React.FC<FolderDialogProps> = ({
  open,
  onOpenChange,
  folder,
  onSuccess,
}) => {
  const isRename = Boolean(folder);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(folder?.name || "");
      setError(null);
    }
  }, [open, folder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Folder name is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = isRename && folder
        ? await foldersApi.rename(folder._id, trimmed)
        : await foldersApi.create(trimmed);
      toast.success(isRename ? "Folder renamed" : "Folder created");
      onSuccess({ ...res.data, itemCount: folder?.itemCount ?? res.data.itemCount ?? 0 });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save folder.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="h-5 w-5 text-primary" />
            {isRename ? "Rename folder" : "New folder"}
          </DialogTitle>
          <DialogDescription>
            {isRename
              ? "Update the display name for this collection."
              : "Organize related documents, links, and notes together."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="folder-name">Folder name</Label>
            <Input
              id="folder-name"
              placeholder="e.g., Research Papers, System Design"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoFocus
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="hero" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isRename ? "Save name" : "Create folder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
