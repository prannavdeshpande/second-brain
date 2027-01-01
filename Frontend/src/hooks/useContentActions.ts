import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { contentApi, triggerBrowserDownload } from "@/lib/api";
import type { ContentItem } from "@/types/api";
import { toast } from "sonner";

export function useContentActions() {
  const queryClient = useQueryClient();
  const [selectedItem, setSelectedItem] = useState<ContentItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [sharingItem, setSharingItem] = useState<ContentItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ContentItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["content"] });
    void queryClient.invalidateQueries({ queryKey: ["folders"] });
    void queryClient.invalidateQueries({ queryKey: ["user-stats"] });
    void queryClient.invalidateQueries({ queryKey: ["user-activity"] });
  };

  const syncUpdatedItem = (updated: ContentItem) => {
    setSelectedItem((prev) => (prev?._id === updated._id ? updated : prev));
    setSharingItem((prev) => (prev?._id === updated._id ? updated : prev));
    setEditingItem((prev) => (prev?._id === updated._id ? updated : prev));
    invalidate();
  };

  const openDetail = (item: ContentItem) => {
    setSelectedItem(item);
    setDetailOpen(true);
    // Fetching it counts as opening it, for "Pick up where you left off", and brings its highlights.
    void contentApi.get(item._id).then(({ data }) => {
      setSelectedItem((now) => (now?._id === data._id ? data : now));
      void queryClient.invalidateQueries({ queryKey: ["content", "opened"] });
    }, () => {});
  };

  const handleToggleFavorite = async (item: ContentItem) => {
    if (!item.isOwner) return;
    const next = !item.isFavorite;
    try {
      const res = await contentApi.update(item._id, { isFavorite: next });
      syncUpdatedItem(res.data);
      toast.success(next ? "Added to favorites" : "Removed from favorites");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update favorite.");
    }
  };

  const handleDownload = async (item: ContentItem) => {
    try {
      const { blob, filename } = await contentApi.download(item._id);
      triggerBrowserDownload(blob, item.source || filename || item.title);
      toast.success("Download started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed.");
    }
  };

  const handleCancel = async (item: ContentItem) => {
    try {
      const res = await contentApi.cancel(item._id);
      syncUpdatedItem(res.data);
      toast.info("Stopping");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel indexing.");
    }
  };

  const handleRetry = async (item: ContentItem) => {
    try {
      const res = await contentApi.retry(item._id);
      syncUpdatedItem(res.data);
      toast.success("It will be read again");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not retry indexing.");
    }
  };

  const confirmDelete = async () => {
    if (!deletingItem) return;
    setDeleteBusy(true);
    try {
      await contentApi.remove(deletingItem._id);
      toast.success(`Deleted "${deletingItem.title}"`);
      if (selectedItem?._id === deletingItem._id) {
        setDetailOpen(false);
        setSelectedItem(null);
      }
      setDeletingItem(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete item.");
    } finally {
      setDeleteBusy(false);
    }
  };

  return {
    selectedItem,
    detailOpen,
    setDetailOpen,
    editingItem,
    setEditingItem,
    sharingItem,
    setSharingItem,
    deletingItem,
    setDeletingItem,
    deleteBusy,
    openDetail,
    syncUpdatedItem,
    handleToggleFavorite,
    handleDownload,
    handleCancel,
    handleRetry,
    confirmDelete,
    invalidate,
  };
}
