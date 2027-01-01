import type {
  Chat,
  ChatListItem,
  ChatMessage,
  LinkDetails,
  ActivityEntry,
  ApiSuccess,
  BillingPeriod,
  ContentItem,
  ContentQueryParams,
  Folder,
  FolderInput,
  Mark,
  Note,
  Notebook,
  NotebookListItem,
  NotebookShare,
  NoteLayers,
  PublicNotebook,
  Review,
  Topic,
  PaginatedResponse,
  PlanId,
  ShareRecipient,
  UserProfile,
  UserStats,
} from "@/types/api";

const RAW_BASE = (import.meta.env.VITE_API_URL as string | undefined) || "http://localhost:5001";
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, "");

const TOKEN_KEY = "sb_token";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler;
}

function buildQueryString(params?: ContentQueryParams): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  if (params.tag) sp.set("tag", params.tag);
  if (params.type && params.type !== "all") sp.set("type", params.type);
  if (params.folder) sp.set("folder", params.folder);
  if (params.favorite) sp.set("favorite", "true");
  if (params.sort) sp.set("sort", params.sort);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (data && typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
  } catch {
    // Fallback below
  }
  if (response.status === 0) return "Unable to reach the server. Check your connection.";
  if (response.status === 413) return "File is too large (maximum 50 MB).";
  if (response.status === 429) return "Too many requests. Please wait a moment and try again.";
  if (response.status >= 500) return "The server encountered an error. Please try again.";
  return `Request failed (${response.status}).`;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {},
): Promise<T> {
  const { skipAuthRedirect = false, headers: initHeaders, body, ...rest } = options;
  const headers = new Headers(initHeaders);
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (body && !(body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...rest, headers, body });
  } catch {
    throw new ApiError(
      `Cannot connect to API at ${API_BASE_URL}. Ensure the backend server is running.`,
      0,
    );
  }

  if (response.status === 401 && !skipAuthRedirect) {
    setStoredToken(null);
    onUnauthorized?.();
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function apiDownloadBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers });
  } catch {
    throw new ApiError(`Cannot connect to API at ${API_BASE_URL}.`, 0);
  }

  if (response.status === 401) {
    setStoredToken(null);
    onUnauthorized?.();
  }
  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  const disposition = response.headers.get("Content-Disposition") || "";
  const match = /filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i.exec(disposition);
  const filename = match ? decodeURIComponent(match[1]) : null;
  const blob = await response.blob();
  return { blob, filename };
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function uploadContentWithProgress(
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<ApiSuccess<ContentItem>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/api/content`, true);
    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status === 401) {
        setStoredToken(null);
        onUnauthorized?.();
      }
      let json: unknown = null;
      try {
        json = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        // Ignore parse failure
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(json as ApiSuccess<ContentItem>);
        return;
      }
      const message =
        json && typeof json === "object" && "message" in json && typeof (json as { message?: unknown }).message === "string"
          ? (json as { message: string }).message
          : xhr.status === 413
            ? "File exceeds the 50 MB limit."
            : `Upload failed (${xhr.status}).`;
      reject(new ApiError(message, xhr.status));
    };

    xhr.onerror = () => {
      reject(new ApiError(`Network error uploading to ${API_BASE_URL}.`, 0));
    };

    xhr.send(formData);
  });
}

export function oauthUrl(provider: "google" | "github"): string {
  return `${API_BASE_URL}/api/auth/${provider}`;
}

// --- Domain API wrappers ---

export const authApi = {
  providers: () => apiRequest<ApiSuccess<{ google: boolean; github: boolean }>>("/api/auth/providers"),
  register: (payload: { email: string; password: string; name?: string }) =>
    apiRequest<{ success: true; token: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<{ success: true; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),
  me: () => apiRequest<ApiSuccess<UserProfile>>("/api/auth/me"),
  changePassword: (payload: { currentPassword?: string; newPassword: string }) =>
    apiRequest<{ success: true; token: string }>("/api/auth/password", {
      method: "PUT",
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),
  logoutAll: () =>
    apiRequest<{ success: true; message?: string }>("/api/auth/logout-all", {
      method: "POST",
    }),
};

export const contentApi = {
  listMine: (params?: ContentQueryParams) =>
    apiRequest<PaginatedResponse<ContentItem>>(`/api/content${buildQueryString(params)}`),
  listShared: (params?: ContentQueryParams) =>
    apiRequest<PaginatedResponse<ContentItem>>(`/api/content/shared${buildQueryString(params)}`),
  listPublic: (params?: ContentQueryParams) =>
    apiRequest<PaginatedResponse<ContentItem>>(`/api/content/public${buildQueryString(params)}`),
  get: (id: string) => apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}`),
  createUrl: (payload: {
    url: string;
    title: string;
    description?: string;
    tags?: string[];
    folder?: string | null;
    isPublic?: boolean;
  }) =>
    apiRequest<ApiSuccess<ContentItem>>("/api/content", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadFile: uploadContentWithProgress,
  update: (
    id: string,
    payload: Partial<{
      title: string;
      description: string;
      tags: string[];
      folder: string | null;
      isPublic: boolean;
      isFavorite: boolean;
    }>,
  ) =>
    apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id: string) =>
    apiRequest<{ success: true; message?: string }>(`/api/content/${id}`, {
      method: "DELETE",
    }),
  cancel: (id: string) =>
    apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}/cancel`, {
      method: "POST",
    }),
  retry: (id: string) =>
    apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}/retry`, {
      method: "POST",
    }),
  preview: (url: string) =>
    apiRequest<ApiSuccess<LinkDetails>>("/api/content/preview", { method: "POST", body: JSON.stringify({ url }) }),
  summarize: (id: string) =>
    apiRequest<ApiSuccess<{ aiSummary: string }>>(`/api/content/${id}/summary`, { method: "POST" }),
  text: (id: string) => apiRequest<ApiSuccess<{ text: string; truncated: boolean }>>(`/api/content/${id}/text`),
  cover: (id: string) => apiDownloadBlob(`/api/content/${id}/cover`),
  download: (id: string) => apiDownloadBlob(`/api/content/${id}/download`),
  listShares: (id: string) =>
    apiRequest<ApiSuccess<ShareRecipient[]>>(`/api/content/${id}/share`),
  share: (id: string, email: string) =>
    apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}/share`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  unshare: (id: string, userId: string) =>
    apiRequest<ApiSuccess<ContentItem>>(`/api/content/${id}/share/${userId}`, {
      method: "DELETE",
    }),
};

export const foldersApi = {
  list: () => apiRequest<ApiSuccess<Folder[]>>("/api/folders"),
  create: (payload: FolderInput) =>
    apiRequest<ApiSuccess<Folder>>("/api/folders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: FolderInput) =>
    apiRequest<ApiSuccess<Folder>>(`/api/folders/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id: string) =>
    apiRequest<{ success: true; message?: string }>(`/api/folders/${id}`, {
      method: "DELETE",
    }),
};

export const notesApi = {
  get: (id: string) => apiRequest<ApiSuccess<Note>>(`/api/content/${id}/note`),
  save: (id: string, payload: { revision: number; marks?: Mark[]; summary?: string }) =>
    apiRequest<ApiSuccess<NoteLayers>>(`/api/content/${id}/note`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  saveText: (id: string, payload: { revision: number; text: string }) =>
    apiRequest<ApiSuccess<NoteLayers & { marksLost: number }>>(`/api/content/${id}/text`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  suggestSummary: (id: string) =>
    apiRequest<ApiSuccess<{ summary: string }>>(`/api/content/${id}/note/suggest`, { method: "POST" }),
};

type NotebookInput = Partial<Pick<Notebook, "title" | "intro" | "draft"> & { items: string[] }>;

export const notebooksApi = {
  list: () => apiRequest<ApiSuccess<NotebookListItem[]>>("/api/notebooks"),
  create: (payload: NotebookInput) =>
    apiRequest<ApiSuccess<Notebook>>("/api/notebooks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  get: (id: string) => apiRequest<ApiSuccess<Notebook>>(`/api/notebooks/${id}`),
  update: (id: string, payload: NotebookInput) =>
    apiRequest<ApiSuccess<Notebook>>(`/api/notebooks/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id: string) => apiRequest<{ success: true }>(`/api/notebooks/${id}`, { method: "DELETE" }),
  share: (id: string) =>
    apiRequest<ApiSuccess<NotebookShare>>(`/api/notebooks/${id}/link`, { method: "POST" }),
  updateShare: (id: string) =>
    apiRequest<ApiSuccess<NotebookShare>>(`/api/notebooks/${id}/link`, { method: "PUT" }),
  unshare: (id: string) => apiRequest<{ success: true }>(`/api/notebooks/${id}/link`, { method: "DELETE" }),
  getPublic: (token: string) =>
    apiRequest<ApiSuccess<PublicNotebook>>(`/api/public/notebooks/${encodeURIComponent(token)}`, {
      skipAuthRedirect: true,
    }),
};

export const reviewApi = {
  get: () => apiRequest<ApiSuccess<Review>>("/api/review"),
  topics: () => apiRequest<ApiSuccess<Topic[]>>("/api/topics/suggested"),
  dismissTopic: (topic: string) =>
    apiRequest<{ success: true }>("/api/topics/dismiss", {
      method: "POST",
      body: JSON.stringify({ topic }),
    }),
};

interface AskOptions {
  language?: string;
  /** Whether AI may add what it knows itself, shown apart from what is in the notes. */
  general?: boolean;
}

export const chatsApi = {
  list: () => apiRequest<ApiSuccess<ChatListItem[]>>("/api/chats"),
  get: (id: string) => apiRequest<ApiSuccess<Chat>>(`/api/chats/${id}`),
  start: (query: string, options: AskOptions & { about?: string }) =>
    apiRequest<ApiSuccess<Chat>>("/api/chats", { method: "POST", body: JSON.stringify({ query, ...options }) }),
  send: (id: string, query: string, options: AskOptions) =>
    apiRequest<ApiSuccess<ChatMessage>>(`/api/chats/${id}/messages`, { method: "POST", body: JSON.stringify({ query, ...options }) }),
  rename: (id: string, title: string) =>
    apiRequest<ApiSuccess<{ title: string }>>(`/api/chats/${id}`, { method: "PUT", body: JSON.stringify({ title }) }),
  remove: (id: string) => apiRequest<{ success: true }>(`/api/chats/${id}`, { method: "DELETE" }),
};

export const searchApi = {
  status: () => apiRequest<ApiSuccess<{ processing: boolean; ai: boolean }>>("/api/search/status"),
};

export const userApi = {
  profile: () => apiRequest<ApiSuccess<UserProfile>>("/api/user/profile"),
  updateProfile: (changes: { name?: string; language?: string | null }) =>
    apiRequest<ApiSuccess<UserProfile>>("/api/user/profile", {
      method: "PUT",
      body: JSON.stringify(changes),
    }),
  stats: () => apiRequest<ApiSuccess<UserStats>>("/api/user/stats"),
  activity: () => apiRequest<ApiSuccess<ActivityEntry[]>>("/api/user/activity"),
  exportData: () => apiDownloadBlob("/api/user/export"),
  deleteAccount: (password?: string) =>
    apiRequest<{ success: true; message?: string }>("/api/user", {
      method: "DELETE",
      body: JSON.stringify(password ? { password } : {}),
    }),
};

export const billingApi = {
  createCheckoutSession: (payload: {
    plan: Exclude<PlanId, "free">;
    period: BillingPeriod;
    successUrl?: string;
    cancelUrl?: string;
  }) =>
    apiRequest<{ success: true; id: string; url: string }>("/api/billing/create-checkout-session", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  customerPortal: (returnUrl?: string) =>
    apiRequest<{ success: true; url: string }>("/api/billing/customer-portal", {
      method: "POST",
      body: JSON.stringify(returnUrl ? { returnUrl } : {}),
    }),
};
