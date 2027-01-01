import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import { PageState } from "@/components/common/PageState";
import { useWorkspace } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { contentApi, reviewApi } from "@/lib/api";
import { deadlineLabel, groupFolders } from "@/lib/folders";
import { cn } from "@/lib/utils";

const Section: React.FC<{ title: string; count?: number; hint: string; children: React.ReactNode }> = ({ title, count, hint, children }) => (
  <section className="surface-card min-w-0 p-5">
    <h2 className="text-xl font-semibold">{title}{count ? ` (${count})` : ""}</h2>
    <p className="mb-3 text-sm text-muted-foreground">{hint}</p>
    {children}
  </section>
);
const Done: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="py-2">{children}</p>;

const Review: React.FC = () => {
  const queryClient = useQueryClient();
  const { folders, openCreateFolder, openRenameFolder } = useWorkspace();
  const [moving, setMoving] = useState<string | null>(null);
  const review = useQuery({ queryKey: ["review"], queryFn: async () => (await reviewApi.get()).data, staleTime: 0 });
  const topics = useQuery({ queryKey: ["topics"], queryFn: async () => (await reviewApi.topics()).data });
  const groups = groupFolders(folders.filter((f) => !f.archivedAt));

  const file = async (id: string, folder: string) => {
    setMoving(id);
    try {
      await contentApi.update(id, { folder });
      await Promise.all(["review", "folders", "content"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not move this item.");
    } finally {
      setMoving(null);
    }
  };

  const dismiss = async (topic: string) => {
    try {
      await reviewApi.dismissTopic(topic);
      await queryClient.invalidateQueries({ queryKey: ["topics"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not hide this topic.");
    }
  };

  if (review.isError) return <PageState error={review.error} onRetry={() => void review.refetch()} />;
  if (!review.data) return <PageState />;
  const { inbox, toDistill, projects, resurface } = review.data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Weekly review</h1>
        <p className="max-w-prose text-muted-foreground">Ten minutes a week keeps your second brain useful. Work through these from top to bottom.</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Sort your inbox" count={inbox.count} hint="Items that aren't in a folder yet. Ask where each will be useful next.">
          {inbox.items.length === 0 ? <Done>Your inbox is empty.</Done> : groups.length === 0 ? (
            <Button size="sm" onClick={openCreateFolder}>Create your first folder</Button>
          ) : (
            <ul className="divide-y divide-border">
              {inbox.items.map((item) => (
                <li key={item._id} className="flex items-center justify-between gap-3 py-2">
                  <Link to={`/library/${item._id}`} className="min-w-0 truncate hover:text-primary">{item.title}</Link>
                  <Select value="" disabled={moving === item._id} onValueChange={(folder) => void file(item._id, folder)}>
                    <SelectTrigger aria-label={`Move ${item.title} to a folder`} className="w-32 shrink-0"><SelectValue placeholder="Move to" /></SelectTrigger>
                    <SelectContent>
                      {groups.map((group) => (
                        <SelectGroup key={group.key}>
                          <SelectLabel>{group.label}</SelectLabel>
                          {group.folders.map((folder) => <SelectItem key={folder._id} value={folder._id}>{folder.name}</SelectItem>)}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Check your projects" count={projects.length} hint="Finished or stopped? Archive it from the folder menu.">
          {projects.length === 0 ? <Done>No active projects. Create a folder and choose “Project”.</Done> : (
            <ul className="divide-y divide-border">
              {projects.map((project) => {
                const due = project.deadline ? deadlineLabel(project.deadline) : null;
                const folder = folders.find((f) => f._id === project._id);
                return (
                  <li key={project._id} className="flex items-start justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <Link to={`/library?folder=${project._id}`} className="font-semibold hover:text-primary">{project.name}</Link>
                      <p className="break-words text-sm text-muted-foreground">{project.goal || "No goal yet"}</p>
                      {due && <p className={cn("text-sm", due.late ? "text-destructive" : "text-muted-foreground")}>{due.text}</p>}
                    </div>
                    {folder && <Button size="sm" variant="ghost" aria-label={`Edit ${project.name}`} onClick={() => openRenameFolder(folder)}>Edit</Button>}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        <Section title="Distill something" count={toDistill.count} hint="Items without a summary, favorites first. One or two is enough.">
          {toDistill.items.length === 0 ? <Done>Everything has a summary.</Done> : (
            <ul className="divide-y divide-border">
              {toDistill.items.slice(0, 5).map((item) => (
                <li key={item._id}><Link to={`/library/${item._id}`} className="block truncate py-2 hover:text-primary">{item.title}</Link></li>
              ))}
            </ul>
          )}
        </Section>
        <div className="space-y-5">
          {resurface && (
            <Section title="Remember this?" hint="You haven't opened it for a while.">
              <Link to={`/library/${resurface._id}`} className="font-semibold hover:text-primary">{resurface.title}</Link>
              {resurface.description && <p className="line-clamp-3 text-sm text-muted-foreground">{resurface.description}</p>}
            </Section>
          )}
          <Section title="Topics to explore" hint="From your own tags.">
            {topics.isError ? <PageState error={topics.error} onRetry={() => void topics.refetch()} /> : !topics.data?.length ? (
              <Done>Give two or more items the same tag to see topics here.</Done>
            ) : (
              <ul className="divide-y divide-border">
                {topics.data.map(({ topic, reason, question }) => (
                  <li key={topic} className="flex items-start justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <Link to={`/ask?q=${encodeURIComponent(question)}`} className="break-words font-semibold hover:text-primary">{question}</Link>
                      <p className="text-sm text-muted-foreground">{reason}</p>
                    </div>
                    <Button size="icon" variant="ghost" aria-label={`Hide ${topic}`} onClick={() => void dismiss(topic)}><X className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
};

export default Review;
