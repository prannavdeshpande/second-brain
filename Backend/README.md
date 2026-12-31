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

The [main README](../README.md) starts everything with one Docker command. It needs only step 2 from here.

| Needs | Version | For |
|---|---|---|
| Node.js | 20.19 or newer | API and worker |
| Python | 3.10 or newer | ML service |
| MongoDB | 5 or newer | All data, the job queue and uploads waiting to be indexed |
| Tesseract | any | Only for reading text in images |
| ffmpeg and `pip install openai-whisper` | any | Only for audio and video |

**1. MongoDB.** Any of these works; there is nothing to create first:

```bash
docker run -d --name second-brain-mongo -p 27017:27017 -v second-brain-mongo:/data/db mongo:7
# or a local install, or a MongoDB Atlas cluster (put its connection string in MONGO_URI)
```

The API creates the collections, runs `migrations/` once each and builds the indexes every time it
starts. If MongoDB can't be reached, it prints `Startup failed` and exits.

**2. Configuration**

```bash
cd Backend
cp .env.example .env
```

| Variable | Without it |
|---|---|
| `MONGO_URI` | **Required.** The API won't start |
| `JWT_SECRET` | **Required**, at least 32 characters: `openssl rand -hex 32` |
| `ML_API_KEY` | **Required.** Any long random value; both services read it from the same `.env` |
| `GOOGLE_API_KEY` | Indexing works, but AI search returns 503 once it finds matching content |
| `RAPIDAPI_KEY` | YouTube, X and Instagram links fail; other links work |
| `S3_BUCKET_NAME` | Originals are kept in `./local_storage` |
| `GOOGLE_CLIENT_*`, `GITHUB_CLIENT_*` | That login returns 503; email and password still work |
| `STRIPE_*` | Billing returns 503; everyone is on the free plan |

`.env.example` explains the rest. `CLIENT_URL` must match the address in the browser exactly:
`http://127.0.0.1:8080` and `http://localhost:8080` are different origins.

**3. Install and run**

```bash
npm install
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

On WSL with the project under `/mnt/`, installing into `.venv` there is very slow. Create it on the Linux
disk and link it instead: `python3 -m venv ~/.venvs/second-brain && ln -s ~/.venvs/second-brain .venv`,
then run the `pip install` above.

Run each in its own terminal, both from `Backend/`:

```bash
.venv/bin/python main.py    # ML service on :8000; downloads an 80 MB model on first use
npm run dev                 # API and worker on :5001
```

Check them with `curl localhost:5001/health` and `curl localhost:8000/health`.

To run workers separately, set `RUN_WORKER=false` for the API and start `npm run worker`.

**4. Optional services**

- **Google / GitHub login:** register `<API_URL>/api/auth/google/callback` or
  `<API_URL>/api/auth/github/callback` as the callback URL.
- **Stripe:** send `checkout.session.completed` and `customer.subscription.created`, `.updated` and
  `.deleted` to `<API_URL>/api/billing/webhook`. Locally:
  `stripe listen --forward-to localhost:5001/api/billing/webhook`, which prints the webhook secret.

### In production

Serve the API and frontend over HTTPS, set `NODE_ENV=production`, set `TRUST_PROXY` to the number of
proxies in front of the API (otherwise all visitors share one login rate limit), and never expose the
ML service to the internet. Rate limits are counted per API process.

---

## Tests

```bash
npm test                                          # API, using a temporary MongoDB
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest tests/ml               # ML service
npm run test:e2e                                  # Everything together, without AI answers
```

See [API.md](./API.md) for the endpoints.
