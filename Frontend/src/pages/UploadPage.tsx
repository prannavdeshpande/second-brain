import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FileUp,
  Folder as FolderIcon,
  Globe,
  Instagram,
  Link2,
  Loader2,
  MessageSquare,
  Upload,
  X,
  Youtube,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useWorkspace } from "@/components/layout/AppLayout";
import { contentApi } from "@/lib/api";
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_SIZE_BYTES,
  detectUrlPlatform,
  formatBytes,
  formatRelativeTime,
  parseTagList,
  safeHttpUrl,
  suggestTitleFromFilename,
  validateUploadFile,
} from "@/lib/format";
import { UNSETTLED_STATUSES } from "@/types/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type UploadMode = "file" | "url" | "note";

const UploadPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { folders } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<UploadMode>("file");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [folderId, setFolderId] = useState("none");
  const [isPublic, setIsPublic] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [url, setUrl] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recentUploadsQuery = useQuery({
    queryKey: ["content", "upload-queue"],
    queryFn: async () => (await contentApi.listMine({ page: 1, limit: 6 })).data,
    refetchInterval: (query) => {
      const items = query.state.data;
      if (!items) return false;
      return items.some((i) => i.status && UNSETTLED_STATUSES.has(i.status)) ? 3500 : false;
    },
  });

  const parsedTags = parseTagList(tagsRaw);
  const detectedPlatform = url ? detectUrlPlatform(url) : "url";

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
    if (!title.trim()) setTitle(suggestTitleFromFilename(candidate.name));
  };

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setTagsRaw("");
    setFolderId("none");
    setIsPublic(false);
    setFile(null);
    setUrl("");
    setNoteBody("");
    setUploadProgress(0);
    setError(null);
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
      if (mode === "url") {
        const cleanUrl = safeHttpUrl(url.trim());
        if (!cleanUrl) {
          setError("Please enter a valid http:// or https:// URL.");
          setSubmitting(false);
          return;
        }
        await contentApi.createUrl({
          url: cleanUrl,
          title: trimmedTitle,
          description: description.trim() || undefined,
          tags: parsedTags,
          folder: folderId === "none" ? null : folderId,
          isPublic,
        });
      } else if (mode === "file") {
        if (!file) {
          setError("Please select a file to upload.");
          setSubmitting(false);
          return;
        }
        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", trimmedTitle);
        if (description.trim()) fd.append("description", description.trim());
        if (parsedTags.length > 0) fd.append("tags", parsedTags.join(","));
        if (folderId !== "none") fd.append("folder", folderId);
        if (isPublic) fd.append("isPublic", "true");
        await contentApi.uploadFile(fd, setUploadProgress);
      } else {
        const body = noteBody.trim();
        if (!body) {
          setError("Write some note content before saving.");
          setSubmitting(false);
          return;
        }
        const slug =
          trimmedTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 60) || "note";
        const mdFile = new File([`# ${trimmedTitle}\n\n${body}\n`], `${slug}.md`, {
          type: "text/markdown",
        });
        const fd = new FormData();
        fd.append("file", mdFile);
        fd.append("title", trimmedTitle);
        fd.append("description", description.trim() || body.slice(0, 180));
        if (parsedTags.length > 0) fd.append("tags", parsedTags.join(","));
        if (folderId !== "none") fd.append("folder", folderId);
        if (isPublic) fd.append("isPublic", "true");
        await contentApi.uploadFile(fd, setUploadProgress);
      }

      toast.success("Added to your library — background indexing started");
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ["content"] });
      void queryClient.invalidateQueries({ queryKey: ["folders"] });
      void queryClient.invalidateQueries({ queryKey: ["user-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["user-activity"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const recentUploads = recentUploadsQuery.data ?? [];

  return (
    <div className="flex flex-col gap-6 pb-10">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[28px] font-semibold leading-[34px] tracking-[-0.4px] text-foreground">
            Upload Source
          </h1>
          <p className="text-sm text-muted-foreground">
            Add files (up to {formatBytes(MAX_FILE_SIZE_BYTES)}), web URLs, or Markdown notes. Indexing runs automatically in the background.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => navigate("/library")}>
          View Content Library
        </Button>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Form Card */}
        <section className="rounded-lg border border-border bg-surface-low p-5 sm:p-6 lg:col-span-8">
          <Tabs
            value={mode}
            onValueChange={(v) => {
              if (!submitting) {
                setMode(v as UploadMode);
                setError(null);
              }
            }}
          >
            <TabsList className="grid w-full grid-cols-3 bg-surface-high">
              <TabsTrigger value="file" className="gap-1.5 text-xs sm:text-sm">
                <FileUp className="h-4 w-4" /> Upload File
              </TabsTrigger>
              <TabsTrigger value="url" className="gap-1.5 text-xs sm:text-sm">
                <Link2 className="h-4 w-4" /> Import URL
              </TabsTrigger>
              <TabsTrigger value="note" className="gap-1.5 text-xs sm:text-sm">
                <FileCode2 className="h-4 w-4" /> Write Note
              </TabsTrigger>
            </TabsList>

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              <TabsContent value="file" className="mt-0">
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
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      pickFile(e.dataTransfer.files?.[0] || null);
                    }}
                    className={cn(
                      "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
                      isDragging
                        ? "border-primary bg-surface-container"
                        : "border-border bg-surface-container/50 hover:border-border-strong hover:bg-surface-container",
                    )}
                  >
                    <Upload className="mb-3 h-8 w-8 text-primary" />
                    <p className="text-sm font-medium text-foreground">
                      Drag and drop a file, or <span className="text-primary underline-offset-2 hover:underline">browse your device</span>
                    </p>
                    <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
                      PDF, DOCX, TXT, MD, images, audio, or MP4 · max {formatBytes(MAX_FILE_SIZE_BYTES)}
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/50 bg-surface-container p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                        <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove file"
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
                  <Label htmlFor="up-url">Source URL</Label>
                  <Input
                    id="up-url"
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=... or any web article"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    required={mode === "url"}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>Supported:</span>
                  <span className={cn("inline-flex items-center gap-1 rounded border px-2 py-0.5", detectedPlatform === "youtube" ? "border-primary text-primary bg-surface-high" : "border-border")}>
                    <Youtube className="h-3.5 w-3.5" /> YouTube
                  </span>
                  <span className={cn("inline-flex items-center gap-1 rounded border px-2 py-0.5", detectedPlatform === "twitter" ? "border-primary text-primary bg-surface-high" : "border-border")}>
                    <MessageSquare className="h-3.5 w-3.5" /> X / Twitter
                  </span>
                  <span className={cn("inline-flex items-center gap-1 rounded border px-2 py-0.5", detectedPlatform === "instagram" ? "border-primary text-primary bg-surface-high" : "border-border")}>
                    <Instagram className="h-3.5 w-3.5" /> Instagram
                  </span>
                  <span className={cn("inline-flex items-center gap-1 rounded border px-2 py-0.5", detectedPlatform === "url" && url ? "border-primary text-primary bg-surface-high" : "border-border")}>
                    <Globe className="h-3.5 w-3.5" /> Web Page
                  </span>
                </div>
              </TabsContent>

              <TabsContent value="note" className="mt-0 space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="up-note">Markdown content</Label>
                  <span className="text-[11px] text-muted-foreground">Indexed as a .md file</span>
                </div>
                <Textarea
                  id="up-note"
                  rows={8}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Write your notes, ideas, or meeting summary in Markdown..."
                  className="font-mono text-xs leading-relaxed"
                  required={mode === "note"}
                />
              </TabsContent>

              <div className="space-y-4 border-t border-border pt-4">
                <div className="space-y-2">
                  <Label htmlFor="up-title">Title *</Label>
                  <Input
                    id="up-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter a descriptive title"
                    maxLength={300}
                    required
                  />
                </div>

                {mode !== "note" && (
                  <div className="space-y-2">
                    <Label htmlFor="up-desc">Description (optional)</Label>
                    <Textarea
                      id="up-desc"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Context or summary..."
                      maxLength={5000}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="up-tags">Tags (comma-separated)</Label>
                    <Input
                      id="up-tags"
                      value={tagsRaw}
                      onChange={(e) => setTagsRaw(e.target.value)}
                      placeholder="rag, research, specs"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="up-folder">Folder</Label>
                    <Select value={folderId} onValueChange={setFolderId}>
                      <SelectTrigger id="up-folder">
                        <SelectValue placeholder="Top level" />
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
                      <Badge key={tag} variant="secondary" className="text-[11px]">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between rounded-lg border border-border bg-surface-container px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Make public</p>
                    <p className="text-xs text-muted-foreground">
                      Visible to other signed-in users once ready
                    </p>
                  </div>
                  <Switch checked={isPublic} onCheckedChange={setIsPublic} disabled={submitting} />
                </div>
              </div>

              {submitting && (mode === "file" || mode === "note") && (
                <div className="space-y-1.5 rounded-lg border border-border bg-surface-container p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-primary">
                      {uploadProgress < 100 ? "Uploading..." : "Queuing for indexing..."}
                    </span>
                    <span className="font-mono tabular-nums text-muted-foreground">{uploadProgress}%</span>
                  </div>
                  <Progress value={uploadProgress} className="h-1.5" />
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={submitting} onClick={resetForm}>
                  Reset
                </Button>
                <Button type="submit" variant="hero" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {mode === "url" ? "Importing..." : "Uploading..."}
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      {mode === "note" ? "Save Note" : mode === "url" ? "Import URL" : "Upload File"}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Tabs>
        </section>

        {/* Live Processing Queue */}
        <aside className="rounded-lg border border-border bg-surface-low lg:col-span-4">
          <header className="border-b border-border px-4 py-3">
            <h2 className="font-headline text-base font-semibold text-foreground">
              Recent uploads &amp; status
            </h2>
            <p className="text-xs text-muted-foreground">Auto-refreshes while items are indexing</p>
          </header>
          <div className="divide-y divide-border">
            {recentUploads.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                No uploads yet.
              </p>
            ) : (
              recentUploads.map((item) => (
                <div key={item._id} className="flex flex-col gap-1.5 px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                    <StatusBadge status={item.status} error={item.error} />
                  </div>
                  <p className="text-[11px] tabular-nums text-muted-foreground">
                    {item.size ? `${formatBytes(item.size)} · ` : ""}
                    {formatRelativeTime(item.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default UploadPage;
