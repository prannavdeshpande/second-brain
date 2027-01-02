# 🧠 Brainly: A Second Brain (Synapary)

> Your AI-powered personal knowledge engine — capture, organise, search, and surface anything.

![React](https://img.shields.io/badge/React-Vite-blue?style=flat-square)
![Node.js](https://img.shields.io/badge/Backend-Node.js%20%2F%20Express-green?style=flat-square)
![FastAPI](https://img.shields.io/badge/ML%20Service-FastAPI-purple?style=flat-square)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-brightgreen?style=flat-square)
![Stripe](https://img.shields.io/badge/Billing-Stripe-orange?style=flat-square)

---

## 📖 About

Synapary is a full-stack, AI-powered knowledge management platform that lets you save, tag, and semantically search any piece of content — web pages, documents, notes, or files. The system pairs a slick React SPA with a Node.js/Express backend and a Python FastAPI ML service for RAG-style (Retrieval-Augmented Generation) indexing and retrieval.

Content is chunked, embedded, and stored in a **Chroma vector database**, making every upload instantly searchable via natural-language queries. Stripe handles subscription billing, Google/GitHub OAuth handles authentication, and AWS S3 stores original files — everything you'd expect from a production-grade SaaS knowledge tool.

---

## ✨ Features

- 🔍 **AI-powered semantic search** — Natural-language queries return an AI-generated answer with ranked source citations via RAG.
- 📥 **File & URL ingestion** — Upload documents or paste a URL; both are chunked, embedded, and indexed automatically via the ML service.
- 🔐 **Auth & OAuth** — Email/password login plus Google and GitHub OAuth via Passport.js, all secured with JWT tokens.
- 🏷️ **Tagging & filtering** — Organise content with custom tags and filter your dashboard to find items instantly.
- 📊 **Activity & usage stats** — Track add, edit, delete, and share events with a user-facing activity feed and usage metrics.
- 💳 **Stripe billing** — Full subscription management: checkout sessions, customer billing portal, and webhook handling.
- 🌗 **Theme toggle** — Light/dark mode support built into the frontend dashboard.
- 🔗 **Content sharing** — Share individual content items with others via the content management layer.

---

## 🏗️ Architecture

### High-level system overview

```mermaid
graph TD
  U([👤 User]) -->|Browser| FE["🖥️ Frontend\nVite · React · TanStack Query"]
  FE -->|REST + JWT| API["⚙️ Backend API\nNode.js · Express"]

  API -->|MongoDB queries| DB[("🍃 MongoDB\nContent · Activity")]
  API -->|multipart: file OR url| MLS["🤖 ML Service\nFastAPI · RAG · Embeddings"]
  API -->|checkout / webhooks| Stripe["💳 Stripe\nBilling · Subscriptions"]

  MLS -->|persist embeddings| VDB[("🔮 Chroma\nVector DB")]
  MLS -->|store originals| S3[("☁️ AWS S3\nFile Storage")]
```

---

### 🔀 Request flow — upload & index content

```mermaid
sequenceDiagram
  autonumber
  participant FE as 🖥️ Frontend
  participant API as ⚙️ Express API
  participant ML as 🤖 FastAPI ML Service
  participant S3 as ☁️ AWS S3
  participant VDB as 🔮 Chroma
  participant DB as 🍃 MongoDB

  FE->>API: POST /api/content (JWT · file OR url · title · tags)
  API->>DB: Save content (queued) + job
  API-->>FE: 201 Created
  Note over API,ML: Background worker
  API->>ML: POST /ingest (file or url)
  ML->>S3: Store original file
  ML->>VDB: Chunk → embed → persist vectors
  ML-->>API: { type, s3_path, chunks }
  API->>DB: Mark content ready
```

---

### 🔍 Request flow — AI search

```mermaid
sequenceDiagram
  autonumber
  participant FE as 🖥️ Frontend
  participant API as ⚙️ Express API
  participant ML as 🤖 FastAPI ML Service
  participant VDB as 🔮 Chroma
  participant DB as 🍃 MongoDB

  FE->>API: POST /api/search (query · JWT)
  API->>ML: POST /query (query text · user id)
  ML->>VDB: Embed query → similarity search
  VDB-->>ML: Top-k matching chunks
  ML-->>API: { answer, sources[] }
  API->>DB: Add titles to sources
  API-->>FE: { answer, enriched sources[] }
```

---

### 🔐 Auth flow — login & OAuth

```mermaid
flowchart TD
  A([👤 User]) --> B{Login method?}
  B -->|Email + Password| C[POST /api/auth/login]
  B -->|Google| D[GET /api/auth/google]
  B -->|GitHub| E[GET /api/auth/github]

  C --> F[Validate credentials\nBcrypt compare]
  D --> G[Passport Google Strategy\nOAuth 2.0]
  E --> H[Passport GitHub Strategy\nOAuth 2.0]

  F --> I{Valid?}
  G --> I
  H --> I

  I -->|Yes| J[Sign JWT token]
  I -->|No| K[401 Unauthorized]

  J --> L[Return JWT to Frontend]
  L --> M[🖥️ Dashboard]
```

---

### 💳 Billing flow — Stripe subscription

```mermaid
flowchart LR
  A([👤 User]) -->|Clicks upgrade| B[POST /api/billing/create-checkout-session]
  B --> C[Create Stripe Checkout Session]
  C --> D[🔗 Redirect to Stripe]
  D -->|Payment success| E[Stripe Webhook\nPOST /api/billing/webhook]
  D -->|Payment cancel| F[Back to Pricing page]
  E --> G[Verify webhook signature]
  G --> H[Update user plan in MongoDB]
  H --> I[✅ Premium access unlocked]
```

---

## 📁 Project structure

```
/
├── Frontend/                  # Vite + React SPA
│   ├── src/
│   │   ├── pages/             # Landing, Login, Signup, Dashboard, Settings, Pricing
│   │   ├── components/        # AddContentDialog, EditContentDialog, UI kit
│   │   ├── hooks/             # use-mobile, use-toast
│   │   └── lib/               # Utility helpers (cn, etc.)
│   ├── index.html
│   ├── vite.config.ts
│   └── README.md              # ← Frontend setup guide
│
├── Backend/                   # Node.js / Express API
│   ├── routes/                # Auth, Content, Search, User, Billing
│   ├── models/                # MongoDB schemas
│   ├── middleware/            # JWT protect, raw body for Stripe
│   ├── server.js
│   └── README.md              # ← Backend setup guide
│
└── README.md                  # ← You are here
```

> 📘 Each sub-directory has its own detailed README — see [Frontend/README.md](./Frontend/README.md) and [Backend/README.md](./Backend/README.md) for full setup instructions.

---

## 🚀 Getting started

### Prerequisites

- Node.js 20.19+
- Python 3.10+ (for the ML service)
- MongoDB (local or Atlas)
- AWS S3 bucket (optional; local disk is used without one)
- Stripe account (optional)
- Docker, for the short way to start it

### 1. Clone the repo

```bash
git clone https://github.com/your-username/second-brain.git
cd second-brain
```

### 2. Start everything with Docker

Copy `Backend/.env.example` to `Backend/.env` and fill in the required values
([which ones](./Backend/README.md#setup)). Then:

```bash
docker compose up -d --build     # start, or update after a code change
docker compose logs -f api ml    # watch what the API and the AI service are doing
docker compose down              # stop; your data stays
```

Open http://localhost:8080. The first build takes a few minutes. The app starts again together with Docker.

**Never add `-v` to `docker compose down`**: that deletes the database and all uploaded files.

Moving from a setup without Docker: stop it, then copy its files and search index over once.

```bash
docker rm -f second-brain-mongo   # only the container; its data is used by the new one
docker compose build ml
docker compose run --rm --no-deps -u root -v "$PWD/Backend:/old:ro" ml sh -c \
  'mkdir -p /data/chroma /data/files; cp -r /old/chroma_db/. /data/chroma/; cp -r /old/local_storage/. /data/files/; chown -R app /data'
```

### Or without Docker, to see code changes at once

```bash
cd Frontend && npm install && npm run dev   # → http://localhost:8080
```

For the API and the AI service, see [Backend/README.md](./Backend/README.md#setup).

---

## 🧰 Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Radix UI, Tailwind CSS |
| Backend | Node.js, Express, Passport.js (Google + GitHub OAuth), JWT |
| ML Service | Python, FastAPI, Gemini (answers, summaries, multilingual embeddings), Chroma vector DB |
| Database | MongoDB (metadata + activity), Chroma (vector embeddings) |
| Storage | AWS S3 (original files) |
| Billing | Stripe (subscriptions, portal, webhooks) |

---

