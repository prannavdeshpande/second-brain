import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FileUp,
  Folder as FolderIcon,
  Link2,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PastedLink } from "@/components/LinkPreview";
import { useLinkAutofill } from "@/hooks/useLinkPreview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { contentApi } from "@/lib/api";
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_SIZE_BYTES,
  formatBytes,
  parseTagList,
  safeHttpUrl,
  suggestTitleFromFilename,
  validateUploadFile,
} from "@/lib/format";
import type { ContentItem, Folder } from "@/types/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export type AddContentMode = "file" | "url" | "note";
/** What was already pasted, dropped or typed before the dialog opened. */
export interface CaptureStart {
  url?: string;
  file?: File;
  note?: string;
}

interface AddContentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: Folder[];
  defaultMode?: AddContentMode;
  defaultFolderId?: string | null;
  start?: CaptureStart;
  onCreated: (item: ContentItem) => void;
}

const AddContentDialog: React.FC<AddContentDialogProps> = ({
  open,
  onOpenChange,
  folders,
  defaultMode = "file",
  defaultFolderId = null,
  start,
  onCreated,
}) => {
  const [mode, setMode] = useState<AddContentMode>(defaultMode);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Common metadata
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [folderId, setFolderId] = useState<string>(defaultFolderId || "none");
  const [isPublic, setIsPublic] = useState(false);

  // File mode
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // URL mode
  const [url, setUrl] = useState("");

  // Note mode
  const linkDetails = useLinkAutofill(mode === "url" ? url : "", setTitle, setDescription);
  const [noteBody, setNoteBody] = useState("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(defaultMode);
      setFolderId(defaultFolderId || "none");
      setError(null);
      setUploadProgress(0);
      if (start?.url) setUrl(start.url);
      if (start?.note) setNoteBody(start.note);
      if (start?.file) pickFile(start.file);
    } else {
      // Reset when closed
      setTitle("");
      setDescription("");
      setTagsRaw("");
      setIsPublic(false);
      setFile(null);
      setUrl("");
      setNoteBody("");
      setError(null);
      setUploadProgress(0);
      setIsDragging(false);
    }
    // `pickFile` only reads the title, which is empty when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultMode, defaultFolderId, start]);

  const parsedTags = parseTagList(tagsRaw);

  const pickFile = (candidate: File | null) => {
    setError(null);
    if (!candidate) return;
    const validationError = validateUploadFile(candidate);
    if (validationError) {
      setError(validationError);
      setFile(null);
      return;
    }
    setFile(candidate);
    if (!title.trim()) {
      setTitle(suggestTitleFromFilename(candidate.name));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    pickFile(dropped || null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Please enter a title.");
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    try {
      let created: ContentItem;

      if (mode === "url") {
        const cleanUrl = safeHttpUrl(url.trim());
        if (!cleanUrl) {
          setError("Please enter a valid http:// or https:// URL.");
          setSubmitting(false);
          return;
        }
        const res = await contentApi.createUrl({
          url: cleanUrl,
          title: trimmedTitle,
          description: description.trim() || undefined,
          tags: parsedTags,
          folder: folderId === "none" ? null : folderId,
          isPublic,
        });
        created = res.data;
      } else if (mode === "file") {
        if (!file) {
          setError("Please select a file to upload.");
          setSubmitting(false);
          return;
        }
        const formData = new FormData();
        formData.append("file", file);
        formData.append("title", trimmedTitle);
        if (description.trim()) formData.append("description", description.trim());
        if (parsedTags.length > 0) formData.append("tags", parsedTags.join(","));
        if (folderId !== "none") formData.append("folder", folderId);
        if (isPublic) formData.append("isPublic", "true");

        const res = await contentApi.uploadFile(formData, (pct) => {
          setUploadProgress(pct);
        });
        created = res.data;
      } else {
        // Create Note: truthfully uploaded as a real Markdown (.md) file via POST /api/content
        const body = noteBody.trim();
        if (!body) {
          setError("Write some note content before saving.");
          setSubmitting(false);
          return;
        }
        const safeSlug = trimmedTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 60) || "note";
        const markdownContent = `# ${trimmedTitle}\n\n${body}\n`;
        const mdFile = new File([markdownContent], `${safeSlug}.md`, { type: "text/markdown" });
        const validationError = validateUploadFile(mdFile);
        if (validationError) {
          setError(validationError);
          setSubmitting(false);
          return;
        }
        const formData = new FormData();
        formData.append("file", mdFile);
        formData.append("title", trimmedTitle);
        formData.append("description", description.trim() || body.slice(0, 180));
        if (parsedTags.length > 0) formData.append("tags", parsedTags.join(","));
        if (folderId !== "none") formData.append("folder", folderId);
        if (isPublic) formData.append("isPublic", "true");

        const res = await contentApi.uploadFile(formData, (pct) => {
          setUploadProgress(pct);
        });
        created = res.data;
      }

      toast.success("Added to your library — indexing started");
      onCreated(created);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Save something</DialogTitle>
          <DialogDescription>
            It is saved at once, and searchable a little later.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={mode}
          onValueChange={(v) => {
            if (!submitting) {
              setMode(v as AddContentMode);
              setError(null);
            }
          }}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-3 bg-hover">
            <TabsTrigger value="file" className="gap-1.5 text-xs sm:text-sm">
              <FileUp className="h-4 w-4" />
              Upload File
            </TabsTrigger>
            <TabsTrigger value="url" className="gap-1.5 text-xs sm:text-sm">
              <Link2 className="h-4 w-4" />
              Import URL
            </TabsTrigger>
            <TabsTrigger value="note" className="gap-1.5 text-xs sm:text-sm">
              <FileCode2 className="h-4 w-4" />
              Write Note
            </TabsTrigger>
          </TabsList>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <TabsContent value="file" className="mt-0 space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_ATTRIBUTE}
                className="sr-only"
                onChange={(e) => {
                  pickFile(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />

              {!file ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-all",
                    isDragging
                      ? "border-primary bg-primary-subtle"
                      : "border-border bg-hover hover:border-border-strong hover:bg-hover",
                  )}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-border-strong bg-primary-subtle text-primary">
                    <Upload className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    Drop a file here, or <span className="text-primary underline-offset-2 hover:underline">browse</span>
                  </p>
                  <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
                    PDF, Word, PowerPoint, Excel, ebooks, emails, text, images, audio or video · max {formatBytes(MAX_FILE_SIZE_BYTES)}
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border-strong bg-primary-subtle p-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove selected file"
                    disabled={submitting}
                    onClick={() => setFile(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </TabsContent>

            <TabsContent value="url" className="mt-0 space-y-3">
              <div className="space-y-2">
                <Label htmlFor="import-url">Source URL</Label>
                <Input
                  id="import-url"
                  type="url"
                  placeholder="https://www.youtube.com/watch?v=... or any web article"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  required={mode === "url"}
                />
              </div>
              <PastedLink details={linkDetails} />
            </TabsContent>

            <TabsContent value="note" className="mt-0 space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="note-body">Markdown note</Label>
                <span className="text-xs text-muted-foreground">You can use Markdown</span>
              </div>
              <Textarea
                id="note-body"
                placeholder="Write notes, meeting takeaways, or ideas in Markdown..."
                rows={7}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                className="font-mono text-xs leading-relaxed"
                required={mode === "note"}
              />
            </TabsContent>

            {/* Shared Metadata */}
            <div className="space-y-4 border-t border-border pt-4">
              <div className="space-y-2">
                <Label htmlFor="content-title">Title *</Label>
                <Input
                  id="content-title"
                  placeholder={
                    mode === "note"
                      ? "Weekly architecture review"
                      : mode === "url"
                        ? "Understanding Attention Is All You Need"
                        : "Enter a descriptive title"
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={300}
                  required
                />
              </div>

              {mode !== "note" && (
                <div className="space-y-2">
                  <Label htmlFor="content-desc">Description (optional)</Label>
                  <Textarea
                    id="content-desc"
                    placeholder="Add context or notes about why you saved this..."
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={5000}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="content-tags">Tags (comma-separated)</Label>
                  <Input
                    id="content-tags"
                    placeholder="For example: ai, design"
                    value={tagsRaw}
                    onChange={(e) => setTagsRaw(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="content-folder">Folder</Label>
                  <Select value={folderId} onValueChange={setFolderId}>
                    <SelectTrigger id="content-folder">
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
              </div>

              {parsedTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {parsedTags.map((tag) => (
                    <Badge key={tag} variant="secondary" className="text-xs">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between rounded-lg border border-border bg-hover px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-medium">Make public</p>
                  <p className="text-xs text-muted-foreground">
                    Visible to other signed-in users once ready
                  </p>
                </div>
                <Switch
                  checked={isPublic}
                  onCheckedChange={setIsPublic}
                  disabled={submitting}
                  aria-label="Make content public"
                />
              </div>
            </div>

            {/* Progress bar during file/note upload */}
            {submitting && (mode === "file" || mode === "note") && (
              <div className="space-y-1.5 rounded-lg border border-border-strong bg-primary-subtle p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-primary">
                    {uploadProgress < 100 ? "Uploading file..." : "Finalizing and queuing for AI indexing..."}
                  </span>
                  <span className="font-mono text-muted-foreground">{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="h-1.5" />
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive bg-hover px-3 py-2.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === "url" ? "Importing..." : "Uploading..."}
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    {mode === "note" ? "Save note" : mode === "url" ? "Import URL" : "Upload file"}
                  </>
                )}
              </Button>
            </div>
          </form>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

export default AddContentDialog;
