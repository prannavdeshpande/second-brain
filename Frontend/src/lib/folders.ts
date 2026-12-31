import type { Folder, FolderKind } from "@/types/api";

export const FOLDER_KINDS: Array<{ kind: FolderKind; label: string; plural: string; hint: string }> = [
  { kind: "project", label: "Project", plural: "Projects", hint: "Has a goal and an end, such as “Launch my portfolio”." },
  { kind: "area", label: "Area", plural: "Areas", hint: "Something you look after for a long time, such as “Health”." },
  { kind: "resource", label: "Resource", plural: "Resources", hint: "A topic you may want again, such as “Design ideas”." },
];

export interface FolderGroup {
  key: FolderKind | "archive";
  label: string;
  folders: Folder[];
}

/** Projects, Areas, Resources and Archive, leaving out empty groups. */
export function groupFolders(folders: Folder[]): FolderGroup[] {
  const active = folders.filter((f) => !f.archivedAt);
  return [
    ...FOLDER_KINDS.map(({ kind, plural }) => ({ key: kind, label: plural, folders: active.filter((f) => f.kind === kind) })),
    { key: "archive" as const, label: "Archive", folders: folders.filter((f) => f.archivedAt) },
  ].filter((group) => group.folders.length > 0);
}

/** Deadlines are whole days, stored as UTC midnight. */
export function deadlineLabel(deadline: string): { text: string; late: boolean } {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((Date.parse(deadline) - today) / 86_400_000);
  if (days === 0) return { text: "Due today", late: false };
  if (days < 0) return { text: `${-days} day${days === -1 ? "" : "s"} late`, late: true };
  if (days <= 14) return { text: `${days} day${days === 1 ? "" : "s"} left`, late: false };
  const date = new Date(deadline).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return { text: `Due ${date}`, late: false };
}
