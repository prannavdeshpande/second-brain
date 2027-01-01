export type ContentStatus =
  | "queued"
  | "processing"
  | "ready"
  | "failed"
  | "cancelling"
  | "cancelled"
  | "deleting";

export const UNSETTLED_STATUSES: ReadonlySet<ContentStatus> = new Set([
  "queued",
  "processing",
  "cancelling",
  "deleting",
]);

export type ContentType =
  | "file"
  | "url"
  | "youtube"
  | "twitter"
  | "instagram"
  | "unknown";

export type PlanId = "free" | "premium" | "pro";
export type BillingPeriod = "monthly" | "yearly";

export interface SubscriptionInfo {
  plan: PlanId;
  status: string;
  currentPeriodEnd?: string;
}

export interface UserProfile {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  providers?: Array<"google" | "github">;
  language?: string;
  hasPassword: boolean;
  plan: PlanId;
  contentLimit: number | null;
  subscription?: SubscriptionInfo | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShareRecipient {
  _id: string;
  email: string;
}

export interface ContentOwner {
  name: string;
}

export interface ContentItem {
  _id: string;
  title: string;
  description: string;
  tags: string[];
  contentType: ContentType;
  fileType?: string;
  source: string;
  size?: number;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  owner?: ContentOwner;
  // Owner-only fields
  status?: ContentStatus;
  error?: string;
  aiSummary?: string;
  image?: string;
  excerpt?: string;
  stage?: string;
  highlight?: string;
  highlightCount?: number;
  isPartial?: boolean;
  isFavorite?: boolean;
  folder?: string | null;
  sharedWith?: string[];
  canRetry?: boolean;
}

export type FolderKind = "project" | "area" | "resource";

export interface FolderInput {
  name?: string;
  kind?: FolderKind;
  goal?: string | null;
  deadline?: string | null;
  archived?: boolean;
}

export interface Folder {
  _id: string;
  name: string;
  kind: FolderKind;
  goal: string | null;
  deadline: string | null;
  archivedAt: string | null;
  createdAt?: string;
  itemCount: number;
}

export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  count: number;
  total: number;
  page: number;
  pages: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface SearchSource {
  index: number;
  contentId: string | null;
  title: string;
  contentType?: ContentType;
  source: string;
  page?: number | null;
  score: number;
  snippet: string;
}

export interface ChatMessage {
  _id: string;
  question: string;
  answer: string;
  general: string;
  sources: SearchSource[];
  createdAt: string;
}

export interface ChatListItem {
  _id: string;
  title: string;
  about: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Chat extends ChatListItem {
  messages: ChatMessage[];
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface UserStats {
  totalContents: number;
  favorites: number;
  shared: number;
  public: number;
  storageBytes: number;
  types: NamedCount[];
  tags: NamedCount[];
}

export type ActivityAction =
  | "add_content"
  | "edit_content"
  | "delete_content"
  | "share_content"
  | "favorite_content";

export interface ActivityEntry {
  _id: string;
  action: ActivityAction;
  content?: string | null;
  title?: string;
  createdAt: string;
}

export interface ContentQueryParams {
  q?: string;
  tag?: string;
  type?: string;
  folder?: string;
  favorite?: boolean;
  sort?: "created" | "opened";
  page?: number;
  limit?: number;
}

export interface LinkDetails {
  type: ContentType;
  title: string;
  description: string;
  image: string;
}

export type MarkLevel = "bold" | "highlight";

export interface Mark {
  start: number;
  end: number;
  level: MarkLevel;
  quote: string;
}

export interface NoteLayers {
  marks: Mark[];
  summary: string;
  revision: number;
  stage: 1 | 2 | 3 | 4;
}

export interface Note extends NoteLayers {
  text: string;
  truncated: boolean;
  editable: boolean;
}

export interface NotebookShare {
  token: string | null;
  updatedAt: string;
}

export interface NotebookItem {
  _id: string;
  title: string;
  description: string;
  contentType: ContentType;
  fileType?: string;
  source: string;
  status?: ContentStatus;
  summary: string;
  highlights: string[];
}

export interface Notebook {
  _id: string;
  title: string;
  intro: string;
  draft: string;
  items: NotebookItem[];
  share: NotebookShare | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookListItem extends Pick<Notebook, "_id" | "title" | "intro" | "createdAt" | "updatedAt"> {
  itemCount: number;
  isShared: boolean;
}

export interface PublicNotebook {
  title: string;
  intro: string;
  draft: string;
  author: string;
  updatedAt: string;
  items: Array<{
    title: string;
    contentType: ContentType;
    fileType?: string;
    url?: string;
    summary: string;
    highlights: string[];
    text?: string;
  }>;
}

export type ReviewItem = Pick<ContentItem, "_id" | "title" | "description" | "contentType" | "fileType" | "createdAt">;

export interface Review {
  inbox: { count: number; items: ReviewItem[] };
  toDistill: { count: number; items: ReviewItem[] };
  projects: Array<{ _id: string; name: string; goal?: string; deadline?: string }>;
  resurface: ReviewItem | null;
  spotlight: (Pick<ContentItem, "_id" | "title" | "contentType" | "fileType"> & { quote: string }) | null;
}

export interface Topic {
  topic: string;
  reason: string;
  question: string;
  contentIds: string[];
}
