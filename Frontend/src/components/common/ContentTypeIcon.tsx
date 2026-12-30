import React from "react";
import {
  FileText,
  FileType,
  Film,
  Globe,
  Headphones,
  Image as ImageIcon,
  Instagram,
  Link2,
  MessageSquare,
  Youtube,
} from "lucide-react";
import type { ContentType } from "@/types/api";
import { DOCUMENT_EXTS, VIDEO_EXTS, isAudioExtension, isImageExtension } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ContentTypeIconProps {
  contentType?: ContentType;
  fileType?: string;
  className?: string;
}

export const ContentTypeIcon: React.FC<ContentTypeIconProps> = ({
  contentType,
  fileType,
  className,
}) => {
  const ext = (fileType || "").toLowerCase();
  const base = cn("w-4 h-4 shrink-0", className);

  if (contentType === "youtube") return <Youtube className={cn(base, "text-rose-400")} />;
  if (contentType === "twitter") return <MessageSquare className={cn(base, "text-sky-400")} />;
  if (contentType === "instagram") return <Instagram className={cn(base, "text-pink-400")} />;
  if (ext === "pdf") return <FileText className={cn(base, "text-red-400")} />;
  if (ext === "md") return <FileType className={cn(base, "text-tertiary")} />;
  if (DOCUMENT_EXTS.has(ext)) return <FileText className={cn(base, "text-primary")} />;
  if (isImageExtension(ext)) return <ImageIcon className={cn(base, "text-emerald-400")} />;
  if (isAudioExtension(ext)) return <Headphones className={cn(base, "text-amber-400")} />;
  if (VIDEO_EXTS.has(ext)) return <Film className={cn(base, "text-fuchsia-400")} />;
  if (contentType === "url") return <Globe className={cn(base, "text-cyan-400")} />;
  return <Link2 className={cn(base, "text-muted-foreground")} />;
};
