import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { contentApi } from "@/lib/api";
import { safeHttpUrl } from "@/lib/format";

/** The title, description and picture behind a link. Pass null to ask for nothing. */
export function useLinkPreview(url: string | null) {
  return useQuery({
    queryKey: ["link-preview", url],
    queryFn: async () => (await contentApi.preview(url as string)).data,
    enabled: Boolean(url),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}

type Setter = Dispatch<SetStateAction<string>>;

/** Fills in a form from a pasted link, without replacing anything the person typed. */
export function useLinkAutofill(raw: string, setTitle: Setter, setDescription: Setter) {
  const link = safeHttpUrl(raw.trim());
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(link), 400); // not for every letter typed
    return () => window.clearTimeout(timer);
  }, [link]);

  const preview = useLinkPreview(settled === link ? link : null);
  const filled = useRef({ title: "", description: "" });
  const { title = "", description = "" } = preview.data ?? {};
  useEffect(() => {
    const previous = filled.current;
    filled.current = { title, description };
    setTitle((now) => (!now.trim() || now === previous.title ? title : now));
    setDescription((now) => (!now.trim() || now === previous.description ? description : now));
  }, [title, description, setTitle, setDescription]);

  return { link, preview: preview.data, loading: Boolean(link) && (settled !== link || preview.isLoading), problem: preview.error?.message };
}
