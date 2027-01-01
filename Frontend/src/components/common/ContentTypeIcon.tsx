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
  const base = cn("h-4 w-4 shrink-0 text-muted-foreground", className);

  if (contentType === "youtube") return <Youtube className={base} />;
  if (contentType === "twitter") return <MessageSquare className={base} />;
  if (contentType === "instagram") return <Instagram className={base} />;
  if (ext === "pdf") return <FileText className={base} />;
  if (ext === "md") return <FileType className={base} />;
  if (DOCUMENT_EXTS.has(ext)) return <FileText className={base} />;
  if (isImageExtension(ext)) return <ImageIcon className={base} />;
  if (isAudioExtension(ext)) return <Headphones className={base} />;
  if (VIDEO_EXTS.has(ext)) return <Film className={base} />;
  if (contentType === "url") return <Globe className={base} />;
  return <Link2 className={base} />;
};
