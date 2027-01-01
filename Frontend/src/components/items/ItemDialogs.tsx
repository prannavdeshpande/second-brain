import React from "react";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ContentDetailDrawer } from "@/components/ContentDetailDrawer";
import EditContentDialog from "@/components/EditContentDialog";
import { useWorkspace } from "@/components/layout/AppLayout";
import { ShareContentDialog } from "@/components/ShareContentDialog";
import type { useContentActions } from "@/hooks/useContentActions";

type Actions = ReturnType<typeof useContentActions>;

/** What the menu of an item can do on this page. */
export const itemActions = (actions: Actions) => ({
  onEdit: actions.setEditingItem,
  onShare: actions.setSharingItem,
  onDelete: actions.setDeletingItem,
  onToggleFavorite: actions.handleToggleFavorite,
  onDownload: actions.handleDownload,
  onCancel: actions.handleCancel,
  onRetry: actions.handleRetry,
});

/** The panel and dialogs behind a list of items. */
export const ItemDialogs: React.FC<{ actions: Actions }> = ({ actions }) => {
  const { folders } = useWorkspace();
  const { selectedItem } = actions;
  return (
    <>
      <ContentDetailDrawer
        item={selectedItem}
        open={actions.detailOpen}
        onOpenChange={actions.setDetailOpen}
        folder={folders.find((folder) => folder._id === selectedItem?.folder)}
        {...itemActions(actions)}
        onEdit={(item) => {
          actions.setDetailOpen(false);
          actions.setEditingItem(item);
        }}
      />
      <EditContentDialog
        open={Boolean(actions.editingItem)}
        onOpenChange={(open) => !open && actions.setEditingItem(null)}
        content={actions.editingItem}
        folders={folders}
        onSaved={actions.syncUpdatedItem}
      />
      <ShareContentDialog
        open={Boolean(actions.sharingItem)}
        onOpenChange={(open) => !open && actions.setSharingItem(null)}
        item={actions.sharingItem}
        onUpdated={actions.syncUpdatedItem}
      />
      <ConfirmDialog
        open={Boolean(actions.deletingItem)}
        onOpenChange={(open) => !open && actions.setDeletingItem(null)}
        title={`Delete "${actions.deletingItem?.title ?? "item"}"?`}
        description="The item, your highlights and its summary are removed for good."
        confirmLabel="Delete"
        destructive
        loading={actions.deleteBusy}
        onConfirm={actions.confirmDelete}
      />
    </>
  );
};
