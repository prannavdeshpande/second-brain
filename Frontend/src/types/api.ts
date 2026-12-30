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
  isPartial?: boolean;
  isFavorite?: boolean;
  folder?: string | null;
  sharedWith?: string[];
  canRetry?: boolean;
}

export interface Folder {
  _id: string;
  name: string;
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

export interface SearchResponse {
  answer: string;
  sources: SearchSource[];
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
  page?: number;
  limit?: number;
}

export interface LinkDetails {
  type: ContentType;
  title: string;
  description: string;
  image: string;
}
