# Second Brain API

Base URL: `http://localhost:5001`. Send `Authorization: Bearer <token>` on everything except
register, login and the OAuth redirects.

Successful responses contain `success: true`. Errors look like
`{ "success": false, "message": "..." }`, and `message` is safe to show to users.

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Missing or expired token: send the user to login |
| 403 | Plan limit reached, or wrong current password |
| 404 | Doesn't exist, or belongs to someone else |
| 409 | Conflicts with the current state |
| 413 / 415 | File over 50 MB / unsupported type |
| 429 | Too many requests |
| 503 | AI, billing or a login provider is unavailable or not configured |

## Auth

| Endpoint | Body | Returns |
|---|---|---|
| `POST /api/auth/register` | `email`, `password` (at least 8 characters), `name?` | `token` |
| `POST /api/auth/login` | `email`, `password` | `token` |
| `GET /api/auth/me` | | Same as `/api/user/profile` |
| `PUT /api/auth/password` | `currentPassword`, `newPassword` | A new `token`; older ones stop working |
| `POST /api/auth/logout-all` | | Every token stops working |

**Google and GitHub:** navigate the browser (not `fetch`) to `/api/auth/google` or
`/api/auth/github`. The API redirects back to one of these, **both of which the frontend must handle**:

- `/auth/callback#token=...`: read `location.hash`, store the token, then clear the hash
- `/login?error=...`: `account_exists`, `email_unverified`, `login_expired` or `login_failed`

## Content

Adding content returns immediately and indexing happens in the background. Poll
`GET /api/content/:id` or the list every few seconds while any item is unsettled.

| `status` | Show | Actions |
|---|---|---|
| `queued`, `processing` | Spinner | Cancel, delete |
| `ready` | Normal; included in AI search | Everything |
| `failed` | `error` | Retry if `canRetry`, delete |
| `cancelling` | Spinner | Delete |
| `cancelled` | Cancelled | Retry if `canRetry`, delete |

A `queued` item can also have an `error`: the last attempt failed and it will be tried again.

| Endpoint | Notes |
|---|---|
| `POST /api/content` | Multipart with `file`, or JSON/multipart with `url`. Also `title` (required), `description`, `tags` (array or comma-separated), `folder`, `isPublic` |
| `GET /api/content` | Your content. Query: `q` (title, description, tags), `tag`, `type` (`pdf`, `youtube`, `url`...), `folder` (id or `none`), `favorite`, `page`, `limit` (at most 100) |
| `GET /api/content/shared` | Shared with you. Same `q`, `tag`, `type` and paging |
| `GET /api/content/public` | Everyone's public content. Same options |
| `GET /api/content/:id` | |
| `PUT /api/content/:id` | Any of `title`, `description`, `tags`, `folder` (`null` to remove), `isPublic`, `isFavorite` |
| `DELETE /api/content/:id` | |
| `POST /api/content/:id/cancel` | |
| `POST /api/content/:id/retry` | |
| `GET /api/content/:id/download` | The original file. Needs the auth header, so fetch it as a blob |
| `POST /api/content/:id/share` | `email` of an existing user |
| `DELETE /api/content/:id/share/:userId` | |

Lists return `{ data, count, total, page, pages }`. An item:

```json
{
  "_id": "...", "title": "...", "description": "", "tags": ["ai"],
  "contentType": "file", "fileType": "pdf", "source": "paper.pdf", "size": 12345,
  "isPublic": false, "createdAt": "...", "updatedAt": "...",
  "isOwner": true, "status": "ready", "isFavorite": false,
  "folder": null, "sharedWith": [], "canRetry": false
}
```

On other people's items the last line and `status`, `error` and `isFavorite` are left out, and
`owner: { "name": "..." }` is added.

## Folders

`GET /api/folders` (with `itemCount`), `POST /api/folders` `{ name }`, `PUT /api/folders/:id` `{ name }`,
`DELETE /api/folders/:id`. Deleting a folder moves its content to the top level.

## AI search

`POST /api/search` `{ "query": "..." }` answers from your own `ready` content.

```json
{ "success": true, "data": {
  "answer": "Chlorophyll absorbs light [1].",
  "sources": [{ "index": 1, "contentId": "...", "title": "Biology", "contentType": "file",
                "source": "bio.pdf", "page": 3, "score": 0.71, "snippet": "..." }]
} }
```

`[1]` in the answer refers to `index`. Several sources can come from the same content item.

## User

| Endpoint | Notes |
|---|---|
| `GET /api/user/profile` | `name`, `email`, `avatar`, `providers`, `plan`, `contentLimit` (`null` = unlimited), `subscription` |
| `PUT /api/user/profile` | `name` |
| `GET /api/user/stats` | `totalContents`, `favorites`, `shared`, `public`, `storageBytes`, `types[]` and `tags[]` as `{ name, count }` |
| `GET /api/user/activity` | Latest 20: `action`, `title`, `createdAt` |
| `GET /api/user/export` | JSON download. Doesn't include the uploaded files |
| `DELETE /api/user` | `password`, if the account has one. Permanent; also cancels the subscription |

## Billing

| Endpoint | Body | Returns |
|---|---|---|
| `POST /api/billing/create-checkout-session` | `plan` (`premium`, `pro`), `period?` (`monthly`, `yearly`), `successUrl?`, `cancelUrl?` | `url` to navigate to |
| `POST /api/billing/customer-portal` | `returnUrl?` | `url` to navigate to |

Return URLs must be on `CLIENT_URL`. The plan changes when Stripe's webhook arrives, which can be a
moment after the user returns, so re-read the profile.
