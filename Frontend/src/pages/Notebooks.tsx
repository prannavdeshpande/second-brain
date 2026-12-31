import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/EmptyState";
import { PageState } from "@/components/common/PageState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notebooksApi } from "@/lib/api";
import { formatDate } from "@/lib/format";

const Notebooks: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useQuery({ queryKey: ["notebooks"], queryFn: async () => (await notebooksApi.list()).data });

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const { data } = await notebooksApi.create({ title: title.trim() });
      void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      navigate(`/notebooks/${data._id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the notebook.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Notebooks</h1>
        <p className="max-w-prose text-muted-foreground">
          Pick the notes you need, write something of your own from them, and share it with a link.
        </p>
      </header>
      <form onSubmit={create} className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label="Title of the new notebook"
          placeholder="What are you making? For example: Talk on calm software"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" disabled={busy || !title.trim()}>New notebook</Button>
      </form>
      {list.isError ? (
        <PageState error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <PageState />
      ) : list.data.length === 0 ? (
        <EmptyState icon={NotebookPen} title="No notebooks yet" description="Give your first one a title above. You can change everything later." />
      ) : (
        <ul className="surface-card divide-y divide-border">
          {list.data.map((notebook) => (
            <li key={notebook._id}>
              <Link to={`/notebooks/${notebook._id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-surface-container">
                <span className="min-w-0">
                  <span className="block truncate text-lg font-bold">{notebook.title}</span>
                  <span className="text-sm text-muted-foreground">
                    {notebook.itemCount} item{notebook.itemCount === 1 ? "" : "s"}, changed {formatDate(notebook.updatedAt)}
                  </span>
                </span>
                {notebook.isShared && (
                  <span className="flex shrink-0 items-center gap-1.5 text-sm text-primary"><Link2 className="h-4 w-4" /> Shared</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Notebooks;
