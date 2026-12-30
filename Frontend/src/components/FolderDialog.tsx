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
import { FOLDER_KINDS } from "@/lib/folders";
import type { Folder, FolderKind } from "@/types/api";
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
  const isEdit = Boolean(folder);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FolderKind>("project");
  const [goal, setGoal] = useState("");
  const [deadline, setDeadline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(folder?.name || "");
      setKind(folder?.kind || "project");
      setGoal(folder?.goal || "");
      setDeadline(folder?.deadline?.slice(0, 10) || "");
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
      // Goal and deadline are kept when a project becomes something else, in case it changes back.
      const payload = { name: trimmed, kind, ...(kind === "project" && { goal: goal.trim() || null, deadline: deadline || null }) };
      const res = folder ? await foldersApi.update(folder._id, payload) : await foldersApi.create(payload);
      toast.success(isEdit ? "Folder saved" : "Folder created");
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
      <DialogContent className="border-border bg-card max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="h-5 w-5 text-primary" />
            {isEdit ? "Edit folder" : "New folder"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Change its name, type, goal or deadline."
              : "Sort by where something will be useful, not by what it is about."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="folder-name">Folder name</Label>
            <Input
              id="folder-name"
              placeholder="For example: Launch my portfolio"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoFocus
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Type</legend>
            {FOLDER_KINDS.map((option) => (
              <label key={option.kind} className="flex cursor-pointer gap-3 rounded border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-surface-container">
                <input type="radio" name="folder-kind" checked={kind === option.kind} onChange={() => setKind(option.kind)} className="mt-1 accent-[hsl(var(--primary))]" />
                <span>
                  <span className="block font-bold">{option.label}</span>
                  <span className="text-sm text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {kind === "project" && (
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <div className="space-y-2">
                <Label htmlFor="folder-goal">Goal (optional)</Label>
                <Input id="folder-goal" placeholder="How will you know it's done?" value={goal} maxLength={500} onChange={(e) => setGoal(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="folder-deadline">Deadline (optional)</Label>
                <Input id="folder-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="hero" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? "Save folder" : "Create folder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
