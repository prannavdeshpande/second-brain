# Second Brain — Backend

The Second Brain backend is a Node.js/Express API that handles authentication, content management (upload/update/share), user activity/stats, and billing (Stripe). For content ingestion and AI-powered search, it forwards uploads/URLs and queries to a Python FastAPI “ML service” that performs RAG-style indexing and retrieval.

---

## Architecture (high-level)

```mermaid
graph TD
  U[User] -->|Browser| FE["Frontend (Vite + React)"]
  FE -->|REST + JWT| API["Backend API (Express)"]
  API -->|MongoDB queries| DB[(MongoDB)]
  API -->|multipart: file OR url| MLS["ML Service (FastAPI)"]
  MLS -->|persist embeddings| VDB[(Chroma Vector DB)]
  MLS -->|store originals| S3[(AWS S3 or local disk)]
  API -->|checkout/webhooks| Stripe[Stripe]
```

> Mermaid preview: GitHub will render the diagram automatically.

---

## Key modules

- **Express server & routing**: request handling, CORS, JSON parsing, route mounting.
- **Auth**: email/password JWT auth + Google/GitHub OAuth (Passport).
- **Content**: CRUD, folders, sharing, downloads, and background indexing (`services/queue.js`).
- **Search**: query → ML service, limited to the user's own content → sources with MongoDB metadata.
- **User**: profile, recent activity feed, usage stats.
- **Billing**: Stripe checkout sessions, customer portal, webhook processing.

---

## Features (backend)

- JWT-protected REST endpoints
- Google + GitHub OAuth using Passport strategies
- Content ingestion via **file upload** or **URL ingestion** (forwarded to ML service)
- AI search endpoint that returns **answer + sources** (from ML service)
- Activity logging (add/edit/delete/share)
- Stripe subscriptions: checkout, billing portal, webhooks

---

## How processing works

```mermaid
sequenceDiagram
  autonumber
  participant FE as Frontend
  participant API as Express API
  participant DB as MongoDB
  participant W as Worker
  participant ML as ML service

  FE->>API: POST /api/content (file or URL)
  API->>DB: Save file (GridFS), content (queued), job
  API-->>FE: 201 Created
  W->>DB: Claim job with a lease
  W->>ML: POST /ingest
  ML->>ML: Extract, store original, embed
  ML-->>W: type, chunks
  W->>DB: ready
```

- **Queue:** jobs live in MongoDB, so there is no Redis to run. A worker renews a lease while it
  works; if it dies, another picks the job up when the lease ends.
- **Status:** `content.status` is the single source of truth (see `models/Content.js`). A job only
  means "look at this item".
- **Cancel and delete:** these change the status. The worker notices, drops the request, and removes
  whatever was indexed. Each attempt has a higher `generation`, and the ML service rejects older
  ones, so a late attempt can't bring deleted data back.
- **Retries:** temporary errors are retried with growing delays (3 attempts by default). Unreadable
  content fails at once. Deletions are retried until they succeed.
- **Sweep:** once a minute, items left without a job by a crash are queued again and abandoned
  uploads are removed.

The ML service must run as **one process**. The API and workers can run as several.

---

## Setup

Needs Node.js 20.19+, Python 3.10+, MongoDB 5+ and, for text in images, Tesseract.

```bash
cd Backend
cp .env.example .env    # fill in the three required values
npm install
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Run each in its own terminal:

```bash
.venv/bin/python main.py    # ML service on :8000; downloads an 80 MB model on first use
npm run dev                 # API and worker on :5001
```

To run workers separately, set `RUN_WORKER=false` for the API and start `npm run worker`.

Database migrations and indexes are applied at startup.

Audio and video also need `pip install openai-whisper` and ffmpeg.

---

## Tests

```bash
npm test                                          # API, using a temporary MongoDB
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest tests/ml               # ML service
```

See [API.md](./API.md) for the endpoints.
