import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Logo } from "@/components/common/Logo";
import { PageState } from "@/components/common/PageState";
import { NotebookView } from "@/components/NotebookView";
import { notebooksApi } from "@/lib/api";

const SharedNotebook: React.FC = () => {
  const { token = "" } = useParams();
  const notebook = useQuery({
    queryKey: ["public-notebook", token],
    queryFn: async () => (await notebooksApi.getPublic(token)).data,
    retry: false,
  });
  return (
    <div className="min-h-screen">
      <header className="border-b border-border px-5 py-4"><Link to="/"><Logo /></Link></header>
      <main className="mx-auto max-w-3xl px-5 py-10">
        {notebook.data ? <NotebookView notebook={notebook.data} /> : <PageState error={notebook.error} onRetry={() => void notebook.refetch()} />}
      </main>
    </div>
  );
};

export default SharedNotebook;
