import React, { useEffect, useState } from "react";
import { Folder as FolderIcon, Globe, Loader2, Save, Star } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { contentApi } from "@/lib/api";
import { parseTagList } from "@/lib/format";
import type { ContentItem, Folder } from "@/types/api";
import { toast } from "sonner";

interface EditContentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: ContentItem | null;
  folders: Folder[];
  onSaved: (updated: ContentItem) => void;
}

const EditContentDialog: React.FC<EditContentDialogProps> = ({
  open,
  onOpenChange,
  content,
  folders,
  onSaved,
}) => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [folderId, setFolderId] = useState<string>("none");
  const [isPublic, setIsPublic] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (content && open) {
      setTitle(content.title);
      setDescription(content.description || "");
      setTagsRaw((content.tags || []).join(", "));
      setFolderId(content.folder || "none");
      setIsPublic(Boolean(content.isPublic));
      setIsFavorite(Boolean(content.isFavorite));
      setError(null);
    }
  }, [content, open]);

  if (!content) return null;

  const parsedTags = parseTagList(tagsRaw);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await contentApi.update(content._id, {
        title: trimmedTitle,
        description: description.trim(),
        tags: parsedTags,
        folder: folderId === "none" ? null : folderId,
        isPublic,
        isFavorite,
      });
      toast.success("Content updated");
      onSaved(res.data);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update content.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">Edit content</DialogTitle>
          <DialogDescription>
            Update metadata, folder placement, tags, and visibility.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-title">Title</Label>
            <Input
              id="edit-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={300}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-description">Description</Label>
            <Textarea
              id="edit-description"
              placeholder="Summarize or annotate this item..."
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={5000}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-tags">Tags (comma-separated)</Label>
            <Input
              id="edit-tags"
              placeholder="ai, architecture, research"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
            />
            {parsedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {parsedTags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-[11px]">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-folder">Folder</Label>
            <Select value={folderId} onValueChange={setFolderId}>
              <SelectTrigger id="edit-folder">
                <SelectValue placeholder="Select a folder" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Top level (No folder)</SelectItem>
                {folders.map((folder) => (
                  <SelectItem key={folder._id} value={folder._id}>
                    <span className="inline-flex items-center gap-2">
                      <FolderIcon className="h-3.5 w-3.5 text-primary" />
                      {folder.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-3 py-2.5">
              <div className="flex items-center gap-2 text-sm">
                <Star className="h-4 w-4 text-amber-400" />
                Favorite
              </div>
              <Switch checked={isFavorite} onCheckedChange={setIsFavorite} aria-label="Favorite" />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-3 py-2.5">
              <div className="flex items-center gap-2 text-sm">
                <Globe className="h-4 w-4 text-primary" />
                Public
              </div>
              <Switch checked={isPublic} onCheckedChange={setIsPublic} aria-label="Public" />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="hero" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EditContentDialog;
