# Second Brain API

The contract between the Express API and the frontend. It describes what the code does today; if the
two ever disagree, the code is right and this file needs fixing.

- [Basics](#basics) · [Authentication](#authentication) · [Content](#content) ·
  [Background processing](#background-processing) · [Sharing and public content](#sharing-and-public-content) ·
  [Folders](#folders) · [Distill](#distill) · [Notebooks](#notebooks) ·
  [Review and topics](#review-and-topics) · [AI search](#ai-search) · [Chats](#chats) · [User and account](#user-and-account) ·
  [Billing](#billing) · [Health](#health)
- [Frontend integration notes](#frontend-integration-notes) · [Not available](#not-available)

---

## Basics

**Base URL:** `http://localhost:5001` in development (`VITE_API_URL` in the frontend).

**Headers**

| Header | When |
|---|---|
| `Authorization: Bearer <token>` | Every endpoint except register, login, the OAuth redirects, `/health` and the Stripe webhook |
| `Content-Type: application/json` | Requests with a JSON body |
| *(none)* | `FormData` uploads: let the browser set the multipart boundary |

No cookies are needed on API calls, so don't use `credentials: 'include'`.

**CORS:** only the exact origin in `CLIENT_URL` is allowed. `http://127.0.0.1:8080` is not
`http://localhost:8080`. Scripts can read the `Content-Disposition` and `Retry-After` response headers.

**Success:** `{ "success": true, "data": ... }`, unless an endpoint below says otherwise.

**Errors:** every error has this shape, and `message` can be shown to the user:

```json
{ "success": false, "message": "Content not found" }
```

There are no error codes in the body. Branch on the HTTP status, not on the message text.

| Status | Meaning | What to do |
|---|---|---|
| 400 | Invalid input, or a malformed id | Show `message` |
| 401 | Token missing, expired or revoked. From login: wrong email or password | Drop the token and go to login (except on the login form) |
| 403 | Plan limit reached, or the current password is wrong. **Never** means "signed out" | Show `message` |
| 404 | Doesn't exist, or belongs to someone else (deliberately the same answer) | Show "not found" |
| 409 | Conflicts with the current state | Refresh, show `message` |
| 413 | File over 50 MB, or a JSON body over 100 KB (3 MB for notes and notebooks) | Show `message` |
| 415 | Unsupported file type | Show `message` |
| 429 | Too many requests; `Retry-After` is in seconds | Wait, don't retry automatically |
| 500 | Unexpected; `message` is always `Server error` | Offer a retry |
| 502 / 503 | A provider failed, or isn't configured on this server | Show `message` |

Any authenticated endpoint can return 401 and 500, so the sections below leave those out.

**Data formats**

| | |
|---|---|
| Ids | `_id`, a 24-character hex string. There is no `id` field. |
| Dates | ISO 8601 in UTC: `"2026-01-31T09:30:00.000Z"` |
| Sizes | Bytes |
| Optional fields | Left out when they have no value, unless shown as `null` below |

**Rate limits**

| Endpoints | Limit |
|---|---|
| Register, login, change password, delete account (counted together) | 20 per 15 minutes per IP address (`AUTH_RATE_LIMIT`) |
| Add content, retry (counted together) | 30 per minute per user |
| AI search, AI summaries (counted together) | 30 per minute per user |
| Link previews | 60 per minute per user |
| Share, notebook links (counted together) | 20 per minute per user |
| Open a shared notebook | 60 per minute per IP address |

---

## Authentication

| Endpoint | Auth |
|---|---|
| [`POST /api/auth/register`](#register-and-log-in) | No |
| [`POST /api/auth/login`](#register-and-log-in) | No |
| [`GET /api/auth/providers`](#google-and-github) | No |
| [`GET /api/auth/google`](#google-and-github) | No, browser navigation |
| [`GET /api/auth/google/callback`](#google-and-github) | No, called by Google |
| [`GET /api/auth/github`](#google-and-github) | No, browser navigation |
| [`GET /api/auth/github/callback`](#google-and-github) | No, called by GitHub |
| [`GET /api/auth/me`](#current-user) | Yes |
| [`PUT /api/auth/password`](#change-password) | Yes |
| [`POST /api/auth/logout-all`](#log-out) | Yes |

### The token

A JWT, valid for 30 days. Treat it as opaque: don't read claims from it, call `/api/auth/me` instead.
There is no refresh token; when it expires, the API returns 401 and the user logs in again.

It stops working early after a password change, "log out everywhere" or account deletion.

The frontend sends it in a header, so it has to be stored where scripts can read it (`localStorage`).
That makes cross-site scripting the main risk: never render `title`, `description`, `snippet` or
`answer` as HTML, only open `source` links that start with `http://` or `https://`, never put the
token in a URL and never log it.

### Register and log in

`POST /api/auth/register`

| Body field | |
|---|---|
| `email` | Required. Case doesn't matter; stored in lower case |
| `password` | Required, at least 8 characters and at most 72 bytes |
| `name` | Optional, at most 100 characters. Default: `New User` |

`201` → `{ "success": true, "token": "eyJ..." }`

Errors: `400`, `409` email already registered, `429`.

`POST /api/auth/login` with `email` and `password`

`200` → `{ "success": true, "token": "eyJ..." }`

Errors: `400` email missing, `401` wrong email or password (also for accounts that only use Google or
GitHub), `429`.

Neither returns the user: call `GET /api/auth/me` next.

### Google and GitHub

1. Navigate the whole page, **not** with `fetch`:
   `window.location.href = API + '/api/auth/google'` (or `/github`).
2. The API sends the browser to the provider, then handles `/api/auth/<provider>/callback` itself.
3. The API redirects to **one of two frontend pages**, both under `CLIENT_URL`:

| Redirect | Meaning |
|---|---|
| `/auth/callback#token=<jwt>` | Signed in |
| `/login?error=<code>` | Failed |

`GET /api/auth/providers` → `{ "success": true, "data": { "google": true, "github": false } }` says which are set up, so
show only those buttons. Starting one that isn't goes to `/login?error=not_configured`.

**`/auth/callback` must:**

1. Read the token from the **fragment**: `new URLSearchParams(location.hash.slice(1)).get('token')`.
2. Remove it from the address bar and history at once: `history.replaceState(null, '', '/auth/callback')`.
3. Store it, then load `GET /api/auth/me`.
4. Go to the dashboard with `replace: true`, so Back doesn't return here.
5. With no token, or if `/me` fails, go to `/login?error=login_failed`.

React's StrictMode runs effects twice in development, so guard against running this twice.

The token is in the fragment because browsers never send that part to a server, which keeps it out of
logs and `Referer` headers. Don't move it to a query parameter.

**`/login?error=` codes**

| Code | Suggested text |
|---|---|
| `account_exists` | This email already has an account. Sign in the way you did before. |
| `not_configured` | This way to sign in isn't set up on the server. |
| `email_unverified` | Your provider didn't give us a verified email address. |
| `login_expired` | The sign-in took too long or was started in another browser. Try again. |
| `login_failed` | Sign-in failed or was cancelled. Try again. |

**Which account you get:** a provider login matches the account already linked to it. Otherwise a new
account is created from the verified email. If that email belongs to an account created with a
**password**, the result is `account_exists`: emails aren't verified at registration, so linking
automatically would let someone who registered your address first share your account. An account
created with one provider is linked to the other when the verified email matches.

### Current user

`GET /api/auth/me` returns exactly the same as [`GET /api/user/profile`](#profile).

### Change password

`PUT /api/auth/password`

| Body field | |
|---|---|
| `currentPassword` | Required when the profile has `hasPassword: true`; ignored otherwise |
| `newPassword` | Same rules as registration |

`200` → `{ "success": true, "token": "eyJ..." }`

**Store the new token at once.** The old one, and every other session, has stopped working.
Accounts that only use Google or GitHub can call this to add a password.

Errors: `400` new password invalid, `403` current password wrong, `429`.

### Log out

- **This device:** there is no endpoint. Delete the token and clear cached data.
- **All devices:** `POST /api/auth/logout-all` → `{ "success": true }`. The token used for the call
  stops working too, so finish by logging out locally.

---

## Content

| Endpoint | Who |
|---|---|
| [`POST /api/content`](#add-content) | Any user with room in their plan |
| [`GET /api/content`](#list-content) | Returns your own |
| [`GET /api/content/shared`](#list-content) | Returns items shared with you |
| [`GET /api/content/public`](#list-content) | Returns everyone's public items |
| [`GET /api/content/:id`](#get-edit-and-delete) | Owner, people it is shared with, anyone if public |
| [`PUT /api/content/:id`](#get-edit-and-delete) | Owner |
| [`DELETE /api/content/:id`](#get-edit-and-delete) | Owner |
| [`GET /api/content/:id/download`](#download-the-original) | Same as `GET /api/content/:id` |
| [`POST /api/content/:id/cancel`](#cancel-and-retry) | Owner |
| [`POST /api/content/:id/retry`](#cancel-and-retry) | Owner |
| [`POST /api/content/preview`](#link-preview) | Any signed-in user |
| [`GET /api/content/:id/cover`](#covers) | Everyone who can see the item |
| [`GET /api/content/:id/text`](#read-in-the-app) | Everyone who can see the item |
| [`POST /api/content/:id/summary`](#ai-summary) | Owner |
| [`GET /api/content/:id/share`](#sharing-and-public-content) | Owner |
| [`POST /api/content/:id/share`](#sharing-and-public-content) | Owner |
| [`DELETE /api/content/:id/share/:userId`](#sharing-and-public-content) | Owner |

Everything with `:id` can return `400` for a malformed id and `404`.

### The content item

An item **you own**:

```json
{
  "_id": "665f1c2e9b1d8a0012345678",
  "title": "Attention is all you need",
  "description": "",
  "tags": ["ai", "papers"],
  "contentType": "file",
  "source": "attention.pdf",
  "fileType": "pdf",
  "size": 2215244,
  "isPublic": false,
  "createdAt": "2026-01-31T09:30:00.000Z",
  "updatedAt": "2026-01-31T09:30:12.000Z",
  "isOwner": true,
  "status": "ready",
  "aiSummary": "The paper introduces...\n- Key point",
  "isPartial": false,
  "isFavorite": false,
  "folder": null,
  "sharedWith": [],
  "canRetry": false
}
```

**Someone else's** item has everything up to `updatedAt`, plus `"isOwner": false` and
`"owner": { "name": "Ada" }`. It never has `status`, `error`, `aiSummary`, `isPartial`, `isFavorite`, `folder`, `sharedWith` or
`canRetry`. Check `isOwner` before showing any of those, or any edit button.

| Field | Notes |
|---|---|
| `contentType` | `file`, `url`, `youtube`, `twitter`, `instagram` or `unknown` (old records only). **A new link always starts as `url`** and changes when processing finishes |
| `source` | The original filename for files, the address for links |
| `fileType` | Lower-case extension. Files only |
| `size` | Files only |
| `updatedAt` | Also changes when the processing status does |
| `status` | See [Background processing](#background-processing) |
| `error` | Only present after a failed attempt |
| `aiSummary` | Missing if there is none. See [AI summary](#ai-summary) |
| `image` | A web page's own preview picture, if it has one. Also in other people's items |
| `excerpt` | How the text of a file begins, at most 300 characters. Missing for links and older items. Also in other people's items |
| `highlight`, `highlightCount` | One passage the owner highlighted, and how many there are. Missing if there are none |
| `stage` | While `status` is `processing`: `reading`, `indexing` or `summarizing`. Can be missing |
| `isPartial` | The link gave only a title and description |
| `isFavorite` | The owner's own favorite. You can't favorite other people's items |
| `folder` | A folder `_id`, or `null` |
| `sharedWith` | User ids. Emails are in `GET /api/content/:id/share` |
| `owner` | Can be missing if that account has just been deleted |

### Covers

`GET /api/content/:id/cover` → a WebP picture up to 640 pixels wide: a small version of a photo, or the first page of a
PDF. It needs the token like every request, so load it with `fetch`, not with `<img src>`. `404` for every other type,
and for files that can't be drawn; `503` for a moment's trouble. For links use `image`.

### Read in the app

`GET /api/content/:id/text` → `{ "success": true, "data": { "text": "...", "truncated": false } }`

The text of any item, at most 1 MB: of a page, an office file, an ebook, or what AI read in a video or picture.
Errors: `404`, `409` not processed yet, `503`.

### Link preview

`POST /api/content/preview` with `{ "url": "https://..." }`, to fill in a form before saving a link.
`200` → `{ "success": true, "data": { "type": "youtube", "title": "...", "description": "...", "image": "https://..." } }`

`description` and `image` can be `""`. X and Instagram give only a generic title. Errors: `400`, `422` the site
refused or the link is wrong, `429` (60 per minute), `503`. The link can still be saved after an error.

### Add content

`POST /api/content`: send **either** a file as `multipart/form-data`, **or** a link as JSON.

| Field | |
|---|---|
| `file` | One file, at most 50 MB |
| `url` | `http` or `https`, at most 2048 characters |
| `title` | **Required**, at most 300 characters. It is not filled in for you |
| `description` | At most 5000 characters |
| `tags` | A JSON array, or one comma-separated string (use this in `FormData`). At most 20 tags of 50 characters. Repeats are dropped; case is kept |
| `folder` | The `_id` of one of your folders |
| `isPublic` | `true` / `false`, also as text. Default `false` |

**File types:** `pdf docx pptx xlsx epub eml html htm csv txt md` ·
`jpg jpeg png gif bmp tiff webp heic heif` · `mp3 mp4 wav m4a flac ogg aac mov webm`.
Checked by extension on upload; a damaged or mislabelled file fails later, during processing. With
`GOOGLE_API_KEY` set, Gemini reads images, recordings and scanned PDFs. Without it, images and audio need
extra software on the server and fail with a clear `error` otherwise.

**Links** can also point straight to such a file. Pages behind a login or that load their text with scripts
often give only a title and description: the item is then `ready` with `isPartial: true`. YouTube videos are
saved word for word with `RAPIDAPI_KEY`, or as detailed notes written by Gemini without it.

There is no separate type for notes: upload the text as a `.md` file.

`201` → `{ "success": true, "data": <item> }` with `status: "queued"`. The item is saved but not
processed yet.

| Error | |
|---|---|
| `400` | A field is invalid, the folder isn't yours, or there isn't exactly one of `file` and `url` |
| `403` | The plan's item limit is reached |
| `413` / `415` | Too large / unsupported type |
| `429` | |

Check size, type and room (`contentLimit` against `totalContents` from the stats) **before** uploading.
When the server refuses a large upload early, browsers may report a network error instead of the message.

### List content

`GET /api/content`, `GET /api/content/shared`, `GET /api/content/public`

| Query | Applies to | |
|---|---|---|
| `page` | All | From 1. Default 1 |
| `limit` | All | Default 50, at most 100 |
| `q` | All | Text in the title, description or tags, ignoring case. Doesn't look inside files: that is AI search |
| `tag` | All | One exact tag, case-sensitive |
| `type` | All | One `contentType` **or** `fileType`: `file`, `youtube`, `pdf`... There is no "all images" value |
| `folder` | Your own only | A folder `_id`, or `none` for items without one |
| `favorite` | Your own only | `true` or `false` |
| `sort` | Your own only | `created` (default) or `opened`: last opened first, leaving out items never opened |

Filters combine with AND. The order is newest first by `createdAt` unless `sort` says otherwise.

```json
{ "success": true, "count": 50, "total": 132, "page": 1, "pages": 3, "data": [] }
```

`count` is the number on this page. `pages` is `0` when nothing matches, and a page past the end is an
empty list, not an error. An invalid filter value returns `400`.

- `/shared` and `/public` only contain items that have finished processing.
- `/public` includes your own public items, with `isOwner: true`. It needs a login like the rest.

### Get, edit and delete

`GET /api/content/:id` → `{ "success": true, "data": <item> }`

`PUT /api/content/:id` with any of `title`, `description`, `tags`, `isPublic`, `isFavorite`, `folder`
→ `{ "success": true, "data": <item> }`

- Only the fields you send change. `tags` replaces the whole list. `folder: null` takes it out of its folder.
- Unknown fields are ignored; if nothing valid is left, `400`.
- The file or link itself can't be changed.

`DELETE /api/content/:id` → `{ "success": true, "message": "Content deleted successfully" }`

- Works in every status, and the item disappears from the API at once. There is no undo.

### Download the original

`GET /api/content/:id/download` returns the file's bytes, not JSON. It needs the `Authorization`
header, so a plain `<a href>` doesn't work: fetch it, then make an object URL from the blob.

The type is always `application/octet-stream`. Name the download with the item's `source`, which is
the original filename, rather than parsing `Content-Disposition`.

It works while the item is still being processed. Errors: `400` the item is a link, `404` the original
no longer exists, `503` temporarily unavailable.

---

## Background processing

Adding content returns immediately; a worker then reads it and indexes it for AI search.

| `status` | Meaning | Show | Buttons |
|---|---|---|---|
| `queued` | Waiting, or waiting to be tried again | Spinner, and `error` if present | Cancel, delete |
| `processing` | Being read and indexed | Spinner | Cancel, delete |
| `ready` | Done; AI search uses it | Nothing special | |
| `failed` | Gave up | `error` | Retry if `canRetry`, delete |
| `cancelling` | Cancel requested, cleaning up | Spinner | Delete |
| `cancelled` | Cancelled, but still saved | "Not indexed" | Retry if `canRetry`, delete |

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing
  processing --> ready
  processing --> queued: temporary problem, tried again
  processing --> failed
  queued --> cancelled: before it ever started
  queued --> cancelling
  processing --> cancelling
  cancelling --> cancelled
  failed --> queued: retry
  cancelled --> queued: retry
```

- **There are no push updates and no percentage.** Poll the list or the item every 2 to 5 seconds while
  something is `queued`, `processing` or `cancelling`, and stop when nothing is.
- Upload progress can be measured in the browser; it only covers sending the file.
- Temporary problems are tried up to 3 times. Damaged, empty or unsupported content fails at once.
- Editing, sharing and favorites work in every status.

### Cancel and retry

`POST /api/content/:id/cancel` → `{ "success": true, "data": <item> }` with `status` `cancelled` or
`cancelling`. `409` if it isn't `queued` or `processing`, which can happen when it finishes just before.

`POST /api/content/:id/retry` → `{ "success": true, "data": <item> }` with `status: "queued"`. Works
for `failed` and `cancelled` items. `409` if the status doesn't allow it, or the uploaded file is gone
(then `canRetry` is `false`, and the user has to upload it again). `429` as for uploads.

Neither needs a body.

---

## Sharing and public content

`POST /api/content/:id/share` with `{ "email": "ada@example.com" }`
→ `{ "success": true, "message": "Content shared with ada@example.com", "data": <item> }`

Errors: `400` already shared, or it is your own email. `404` nobody has an account with that email.
`429`.

`GET /api/content/:id/share` → who it is shared with, for the share dialog:

```json
{ "success": true, "data": [{ "_id": "665f...", "email": "ada@example.com" }] }
```

`DELETE /api/content/:id/share/:userId` → `{ "success": true, "data": <item> }`. Uses the `_id` from
above. Removing someone it isn't shared with also succeeds.

- Shared access is read-only: view and download.
- The other person isn't notified; the item appears in their `/shared` list once it is `ready`.
- To publish an item, `PUT` it with `isPublic: true`. Public means **any signed-in user**. There are no
  anonymous links.
- Shared and public items of other people are **not** used by your AI search.

---

## Folders

Folders are flat (no nesting), private, and an item is in one folder at most.

| Endpoint | Body | Returns `data` |
|---|---|---|
| `GET /api/folders` | | All folders, by name. Not paged |
| `POST /api/folders` | `name`, and optionally `kind`, `goal`, `deadline` | `201`, the folder |
| `PUT /api/folders/:id` | Any of `name`, `kind`, `goal`, `deadline`, `archived` | The folder |
| `DELETE /api/folders/:id` | | No `data`; `message: "Folder deleted"` |

```json
{
  "_id": "665f...", "name": "Portfolio site", "kind": "project", "goal": "Go live",
  "deadline": "2026-03-01T00:00:00.000Z", "archivedAt": null,
  "createdAt": "2026-01-31T09:30:00.000Z", "itemCount": 12
}
```

- `name`: required, at most 100 characters, unique among your folders (case-sensitive).
- `kind`: `project`, `area` or `resource` (the default, also for folders made before kinds existed).
- `goal` (at most 500 characters) and `deadline` (`YYYY-MM-DD`): `null` clears them.
- `archived`: `true` or `false`. A folder keeps its `kind` while archived, so restoring puts it back.
  Its items stay in the library and in search.
- Deleting a folder **keeps its items**; their `folder` becomes `null`.
- Move an item with `PUT /api/content/:id` and `folder`.

Errors: `400`, `404` not your folder, `409` you already have a folder with this name.

---

## AI summary

New items get a summary while they are processed, if `GOOGLE_API_KEY` is set and they have at least 300
characters. It is in `aiSummary`, plain text with key points on lines starting with `- `, and only the owner
sees it. If it can't be made, the item is saved without one.

`POST /api/content/:id/summary` writes it again, or for the first time for older items. No body.
`200` → `{ "success": true, "data": { "aiSummary": "..." } }`

Errors: `404`, `409` not processed yet, `422` too little text, `429`, `503` the AI provider is unavailable
or not configured.

---

## Distill

What the owner has drawn out of one item, in layers: the text, bold passages, highlights, a summary.
Only for the owner; everyone else gets `404`, even for public items.

| Endpoint | Body | Returns `data` |
|---|---|---|
| `GET /api/content/:id/note` | | The text and its layers |
| `PUT /api/content/:id/note` | `revision`, and `marks` and/or `summary` | The layers |
| `PUT /api/content/:id/text` | `revision`, `text` | The layers and `marksLost` |
| `POST /api/content/:id/note/suggest` | | `{ "summary": "..." }`, **not saved** |

```json
{
  "text": "The best idea. Another idea.",
  "truncated": false,
  "editable": true,
  "marks": [{ "start": 4, "end": 8, "level": "highlight", "quote": "best" }],
  "summary": "Pick the best.",
  "revision": 3,
  "stage": 4
}
```

- `stage`: `1` nothing yet, `2` has bold, `3` has highlights, `4` has a summary.
- `marks` replaces the whole list, at most 500. `start` and `end` are JavaScript string positions in
  `text`; `quote` must be exactly that part, at most 5000 characters. `level` is `bold` or `highlight`.
- `summary`: at most 10000 characters. `""` clears it.
- Send the `revision` you last received. `409` means that the note was changed elsewhere: load it again.
- `editable` is true only for Markdown and text files up to 1 MB. Saving text replaces the original
  file, and the item goes back to `queued` until it is indexed again. Marks move with their words;
  `marksLost` counts those whose words are gone.
- Other items show the text that was extracted from them, which can differ from the original's layout.
- Suggestions need the AI provider and count towards the search limit.

Errors: `400`, `404`, `409` changed elsewhere, or not processed yet, `413`, `422` too little text to summarize, `429`, `503`.

---

## Notebooks

An ordered selection of items with the person's own writing, which can be shared by link.

| Endpoint | Body | Returns `data` |
|---|---|---|
| `GET /api/notebooks` | | At most 200, last changed first: `_id`, `title`, `intro`, `itemCount`, `isShared`, dates |
| `POST /api/notebooks` | `title`, and optionally `intro`, `draft`, `items` | `201`, the notebook |
| `GET /api/notebooks/:id` | | The notebook |
| `PUT /api/notebooks/:id` | Any of the same fields | The notebook |
| `DELETE /api/notebooks/:id` | | No `data`. Its link stops working; its items stay |
| `POST /api/notebooks/:id/link` | | `201`, `{ "token": "...", "updatedAt": "..." }` |
| `PUT /api/notebooks/:id/link` | | The same, after updating the shared copy |
| `DELETE /api/notebooks/:id/link` | | No `data`. The link stops working at once |
| `GET /api/public/notebooks/:token` | | The shared copy. **No login** |

```json
{
  "_id": "665f...", "title": "Calm software", "intro": "", "draft": "# My talk",
  "createdAt": "...", "updatedAt": "...",
  "share": { "token": "q3J...", "updatedAt": "..." },
  "items": [{
    "_id": "665f...", "title": "A talk", "description": "", "contentType": "youtube", "source": "https://...",
    "status": "ready", "summary": "Reduce noise.", "highlights": ["Quiet is a feature"]
  }]
}
```

- `items` in a request is a list of content ids, at most 50, all your own. `title` at most 200
  characters, `intro` 2000, `draft` 200000 (Markdown).
- `share` is `null` when there is no link. `share.token` is `null` if the server's `JWT_SECRET` changed
  since: the link still works but can't be shown, so offer to stop sharing and make a new one.
- **Anyone with the link can read it.** They get a copy from the moment it was shared or last updated:
  later changes stay private until `PUT .../link`. Deleting an item removes it from the copy at once.
- The public copy has `title`, `intro`, `draft`, `author` (your name), `updatedAt` and `items` with
  `title`, `contentType`, `fileType`, `url`, `summary`, `highlights`, and `text` for Markdown and text
  notes. It has no ids, email, file names, folders or tags. Other files are not included, only named.

Errors: `400`, `404`, `409` already shared, or not shared, `413` too large to share, `429`, `503`.

---

## Review and topics

| Endpoint | Body | Returns `data` |
|---|---|---|
| `GET /api/review` | | What a weekly review needs |
| `GET /api/topics/suggested` | | At most 6 topics, `[]` for a new account |
| `POST /api/topics/dismiss` | `topic` | No `data`. It isn't suggested again |

- Review: `inbox` (items in no folder) and `toDistill` (items without a summary, favourites first), each
  `{ "count": 12, "items": [...] }` with at most 10 items; `projects`, the active ones by deadline; and
  `resurface`, one item not opened for 21 days or `null`. `spotlight` is one of the person's own highlights, another
  each day: `{ "_id", "title", "contentType", "fileType", "quote" }`, or `null` if they have none.
- A topic is a tag on at least two items:
  `{ "topic": "design", "reason": "3 items, none summarized yet", "question": "...", "contentIds": [] }`.
  The reason is counted from the person's content, not written by AI.

---

## AI search

`POST /api/search` with `{ "query": "How do plants make energy?" }` (at most 2000 characters)

Questions can be in any language, also about items in another one. The answer is in the language of the
question, or in the profile's `language` if set. Send `language` to choose for one question: a code such as
`hi`, or `""` for that of the question.

```json
{
  "success": true,
  "data": {
    "answer": "Plants turn sunlight into chemical energy [1].",
    "sources": [
      {
        "index": 1,
        "contentId": "665f...",
        "title": "Biology notes",
        "contentType": "file",
        "source": "bio.pdf",
        "page": 3,
        "score": 0.7132,
        "snippet": "Photosynthesis converts sunlight into..."
      }
    ]
  }
}
```

| Field | Notes |
|---|---|
| `answer` | Written by an AI model. Can contain Markdown |
| `index` | What `[1]` in the answer refers to. The answer might not cite every source, and could contain a number with no source: leave that one as text |
| `contentId` | The item, always one of your own. **Several sources can share it**, so use `index` as the list key |
| `title`, `contentType` | `contentType` is missing, and `title` falls back to `source`, if the item was deleted a moment ago |
| `page` | PDFs only, otherwise `null` |
| `score` | Similarity, about 0 to 1 (rarely below 0). For ordering, not a confidence |
| `snippet` | The first 300 characters of the passage |

- Optional `contentId`: answer from that item alone, reading all of it (up to about 100,000 characters).
  `404` if it isn't your own `ready` item.
- Otherwise it uses only your own `ready` items, at most 5 passages, best match first.
- With nothing indexed, `sources` is `[]` and `answer` says that nothing was found. That is a `200`.
- Each question stands alone; for a conversation use [chats](#chats). Nothing is streamed.
- `sources` lists only the passages that the answer cites.
- `general: true` lets AI add what it knows itself, in a separate `general` field that must be shown apart from
  `answer`. Either can be `""`. Without it, `general` is always `""`.
- Answers usually take a few seconds and can take up to 90, so show a loading state.

Errors: `400` empty or too long, `429`, `503` the AI provider or processing service is unavailable or
not configured.

---

## Chats

| Endpoint | Body | Returns `data` |
|---|---|---|
| `GET /api/chats` | | The last 200, newest first: `_id`, `title`, `about`, dates |
| `POST /api/chats` | `query`, and optionally `about`, `language`, `general` | `201`, the chat with its first message |
| `GET /api/chats/:id` | | The chat with all `messages` |
| `POST /api/chats/:id/messages` | `query`, and optionally `language`, `general` | `201`, the new message |
| `PUT /api/chats/:id` | `title`, at most 200 characters | `_id`, `title` |
| `DELETE /api/chats/:id` | | No `data` |

A message is `{ "_id", "question", "answer", "general", "sources", "createdAt" }`, with the same fields as in
[AI search](#ai-search). Follow-up questions know the last 6 messages. `about` is the `_id` of an item, to keep the
whole chat about it. When an item is deleted, its passages leave `sources` too.

A question is saved only once it is answered. Errors: `400`, `404`, `409` over 200 messages, `429` counted with AI
search, `503`.

### AI status

`GET /api/search/status` → `{ "processing": true, "ai": true }` in `data`. `processing` is false while the AI service
can't be reached, and `ai` is false if it has no `GOOGLE_API_KEY`.

---

## User and account

### Profile

`GET /api/user/profile` (the same as `GET /api/auth/me`), and `PUT /api/user/profile` with `name`
(at most 100 characters) and/or `language` (a code such as `hi` or `pt-BR`, used for answers and summaries;
`null` clears it), both return:

```json
{
  "success": true,
  "data": {
    "_id": "665f...",
    "name": "Ada",
    "email": "ada@example.com",
    "avatar": "https://...",
    "createdAt": "2026-01-31T09:30:00.000Z",
    "updatedAt": "2026-01-31T09:30:00.000Z",
    "providers": ["google"],
    "hasPassword": false,
    "plan": "premium",
    "contentLimit": null,
    "subscription": {
      "plan": "premium",
      "status": "active",
      "currentPeriodEnd": "2026-02-28T09:30:00.000Z"
    }
  }
}
```

| Field | Notes |
|---|---|
| `avatar` | Only from Google or GitHub, otherwise missing. Can't be uploaded or changed |
| `providers` | `[]`, or `google` and/or `github` |
| `hasPassword` | Whether to ask for the current password when changing it or deleting the account. **Don't work this out from `providers`**: an account can have both |
| `plan` | **What the user is entitled to now:** `free`, `premium` or `pro`. Use this one for the UI |
| `contentLimit` | Items allowed: `50` on free, `null` for unlimited |
| `subscription` | The Stripe record, or `null`. Use it only for billing details |

The email address can't be changed.

`subscription.plan` can differ from `plan`: after a failed payment it is still `premium` with status
`past_due`, while `plan` is `free`. After starting a checkout without paying it is `free` / `active`
with no `currentPeriodEnd`. `status` is one of `active`, `trialing`, `past_due`, `unpaid`, `canceled`,
`incomplete`, `incomplete_expired`, `paused`.

### Usage

`GET /api/user/stats`

```json
{
  "success": true,
  "data": {
    "totalContents": 42,
    "favorites": 5,
    "shared": 3,
    "public": 1,
    "storageBytes": 73400320,
    "types": [{ "name": "pdf", "count": 20 }],
    "tags": [{ "name": "ai", "count": 11 }]
  }
}
```

- Covers your own items in every status. `shared` counts items you shared with others.
- `types` and `tags` are the 10 most used. A type's `name` is a `fileType`, or the `contentType` for
  links; both work as `?type=` in lists.
- For a usage bar, compare `totalContents` with the profile's `contentLimit`. There is no storage limit.

### Activity

`GET /api/user/activity` → the latest 20 entries, newest first. Not paged.

```json
{ "_id": "665f...", "action": "add_content", "content": "665f...", "title": "Biology notes",
  "createdAt": "2026-01-31T09:30:00.000Z" }
```

`action` is `add_content`, `edit_content`, `delete_content`, `share_content` or `favorite_content`.
`content` may point to an item that no longer exists; `title` is a copy, so it still reads well.
Entries also have `user`, `updatedAt` and `__v`, which can be ignored.

### Export

`GET /api/user/export` → the file `second-brain-export.json`. Needs the auth header, so download it
as a blob. It is **not** wrapped in `success` / `data`:

```json
{ "exportedAt": "...", "user": {}, "folders": [], "contents": [], "activity": [] }
```

Contains details about the items, not the uploaded files or the text inside them.

### Delete the account

`DELETE /api/user` with `{ "password": "..." }`, needed only when `hasPassword` is `true`
→ `{ "success": true, "message": "Account deleted" }`

Permanent and immediate: cancels the subscription and deletes all content. Ask for confirmation, and
clear the token afterwards.

Errors: `403` wrong password, `429`, `502` the subscription couldn't be cancelled, so **nothing was
deleted**.

---

## Billing

Payment happens on Stripe's own pages. The frontend never handles card details and needs no Stripe key.

### Start a subscription

`POST /api/billing/create-checkout-session`

| Body field | |
|---|---|
| `plan` | `premium` or `pro` |
| `period` | `monthly` (default) or `yearly` |
| `successUrl` | Default `<CLIENT_URL>/settings?checkout=success` |
| `cancelUrl` | Default `<CLIENT_URL>/pricing` |

`200` → `{ "success": true, "id": "cs_...", "url": "https://checkout.stripe.com/..." }`. Navigate to `url`.

Errors: `400` unknown plan, no price configured for that plan and period, or a return URL outside
`CLIENT_URL`. `409` already subscribed: send the user to the portal instead. `503` billing isn't
configured.

**After payment:** the plan changes when Stripe notifies the API, usually within seconds of the user
returning. Reload the profile every few seconds until `plan` changes, and don't treat
`?checkout=success` as proof of payment.

### Manage a subscription

`POST /api/billing/customer-portal` with optional `returnUrl` (default `<CLIENT_URL>/settings`)
→ `{ "success": true, "url": "https://billing.stripe.com/..." }`. Navigate to `url`.

For changing plan, cancelling, payment methods and invoices. Errors: `400` this user has never started
a checkout, or a return URL outside `CLIENT_URL`. `503` billing isn't configured.

### Not for the frontend

`POST /api/billing/webhook` is called by Stripe and rejects anything without Stripe's signature.

The API doesn't provide prices. Amounts on the pricing page are the frontend's own text and have to be
kept equal to the prices set up in Stripe. The only difference between plans that the API enforces is
the 50-item limit on free.

---

## Health

`GET /health` → `200 { "status": "healthy" }`, or `503 { "status": "unhealthy" }` when the database is
unreachable. No auth. It doesn't check the AI service. `GET /` returns a welcome message.

---

## Frontend integration notes

| Topic | Correct handling |
|---|---|
| Ids | Use `_id` everywhere. `sources[].contentId` is the same value |
| Dates | `new Date(value)`; show in the user's time zone |
| Link types | Don't rely on `contentType` until the item is `ready` |
| Folder on an item | An id. Look the name up in `GET /api/folders` |
| Favorites | `PUT` with `isFavorite`; there is no separate endpoint |
| Public | `PUT` with `isPublic`; there is no separate endpoint |
| Upload response | `201` means saved, not searchable. Add it to the list and start polling |
| Processing states | Handle all six in the table above. `deleting` is internal and never returned |
| Password fields | Decide with `hasPassword` |
| Plan checks | Use `plan`, not `subscription.plan` |
| After changes | Reload folders (`itemCount`) and stats after adding, moving or deleting |

## Not available

The API has none of these. Hide them in the UI rather than showing made-up data:

- Password reset and email verification (no email is sent at all), changing the email, uploading an avatar
- Linking Google or GitHub from the settings page, two-factor login, a list of active sessions
- Notifications, likes, comments, team workspaces, sharing with edit rights, links to a single item
- Nested folders, bulk actions, sorting options, undoing a delete
- Chat history, streamed answers, limiting a search to one folder
- Similarity between items (a graph can only connect them by tags and folders)
- Prices, invoices and "cancels on" dates (Stripe's portal has them), live updates (poll instead)
