# LeadDesk

LeadDesk is a simple, readable full-stack lead manager built as a monorepo with React, Express, MongoDB Atlas, shared Zod validation, signed httpOnly session cookies, webhook notifications, and a daily summary endpoint.

LeadDesk is deployed at **https://leaddesk-tzbw.onrender.com**.

## Project Structure

```text
LeadDesk/
├── shared/
│   └── validation.js          # Shared Zod schemas & phone normalization (client + server)
├── server/
│   ├── src/
│   │   ├── index.js           # Connects to MongoDB, ensures indexes, starts Express
│   │   ├── app.js             # Middleware, routes, production static fallback, error handler
│   │   ├── config.js          # Central environment variable loader
│   │   ├── db.js              # MongoClient helper & startup index creation
│   │   ├── middleware/auth.js # Verifies signed JWT cookie on /api/admin/*
│   │   ├── routes/            # leads.js, admin.js, cron.js
│   │   ├── services/          # leads.js, rateLimit.js, auth.js, webhook.js
│   │   └── utils/             # csv.js, dates.js
│   └── tests/                 # Vitest + mongodb-memory-server test suites
├── client/
│   └── src/
│       ├── pages/             # EnquiryPage, AdminLoginPage, AdminDashboardPage
│       └── components/        # ProtectedRoute, StatusBadge, LeadRow
├── OPERATIONS.md              # Non-technical operations & troubleshooting guide
├── BUGHUNT.md                 # Part 3 security review and fixed login example
└── .env.example               # Required environment variable names
```

## Environment Variables

Copy `.env.example` to `.env` locally (never commit `.env`).

- `MONGODB_URI`
- `ADMIN_PASSWORD`
- `SESSION_SECRET`
- `WEBHOOK_URL` (optional; skipped silently if blank)
- `CRON_SECRET`
- `NODE_ENV`
- `PORT`

## Run Locally

```bash
npm install
cp .env.example .env
# Fill in your MongoDB Atlas URI, ADMIN_PASSWORD, SESSION_SECRET, and CRON_SECRET
npm run dev
```

- Frontend (Vite): `http://localhost:5173` (proxies `/api` to Express)
- Backend (Express): `http://localhost:4000`
- Admin dashboard: `http://localhost:5173/admin`

## Tests & Linting

```bash
npm test
npm run lint
```

Tests run with Vitest and `mongodb-memory-server`, covering shared validation, phone normalization, 24-hour deduplication, MongoDB rate limiting, honeypot handling, CSV injection escaping, admin authentication, webhook retries, and the `Asia/Kolkata` daily summary endpoint.

## Production Build & Manual Render Deployment

The live service is: **https://leaddesk-tzbw.onrender.com**.

LeadDesk deploys manually as a **single Render Web Service**. Do not use a Blueprint for this setup. In production, Express serves `client/dist` and falls back to `index.html` for non-`/api` routes.

1. Push the `main` branch only after the branch has been reviewed.
2. In Render, open **New > Web Service** and connect the LeadDesk repository.
3. Select the repository root and configure:
   - **Environment:** `Node`
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. In **Environment**, add these values without quoting secrets:
   - `NODE_ENV` = `production`
   - `MONGODB_URI`
   - `ADMIN_PASSWORD`
   - `SESSION_SECRET`
   - `CRON_SECRET`
   - `WEBHOOK_URL` (optional)
5. Deploy. Verify `/api/health`, the public lead form, and `/admin` on the live service.

Never commit `.env`, secrets, or the live secret values to the repository.

### Daily Summary Cron Job

`GET /api/cron/daily` returns counts for leads created yesterday in `Asia/Kolkata` time and requires the `x-cron-secret` header.

- **Option A — Render Cron Job:** schedule daily at `30 18 * * *` (00:00 IST) or `30 3 * * *` (09:00 IST) with command:
  ```bash
  curl -sf -H "x-cron-secret: $CRON_SECRET" "https://leaddesk-tzbw.onrender.com/api/cron/daily"
  ```
- **Option B — Free external scheduler (e.g. cron-job.org):** send a daily `GET` request to `https://leaddesk-tzbw.onrender.com/api/cron/daily` with custom header `x-cron-secret: <configured-CRON_SECRET>`.

## Learning the code

If the project feels too complex, start with [`LEARNING_GUIDE.md`](./LEARNING_GUIDE.md). It explains the request flow in plain language and identifies the first files to read.

## 50,000 leads/day, 20 staff: what breaks first and what would you change?

At 50,000 leads/day (~0.6 writes/sec average, much higher in bursts), four things break first. First, unindexed or leading-wildcard `$regex` search and large `skip()` pagination degrade fast; I would add compound indexes (`{ createdAt: -1, budget: 1 }`), move to cursor pagination, and use MongoDB Atlas Search or text indexes for search. Second, `getLeadsForExport` loads every matching row into memory at once; I would stream CSV rows with a cursor or offload large exports to a background job that emails a download link. Third, our dedupe check (`findOneAndUpdate` then `insertOne`) has a small race window under concurrent duplicate submits, and MongoDB-backed rate limiting adds write load on every hit; I would move rate limiting to Redis and enforce dedupe with a time-bucketed unique key or atomic upsert. Fourth, inline webhook retries block request threads for seconds; I would push qualified events onto a durable queue (e.g. BullMQ/SQS) with separate retry workers. Finally, I would tune MongoDB connection pooling and add optimistic version checks (`updatedAt`/`version`) so two staff editing the same lead do not silently overwrite each other.

## What I'd improve with 2 more days

- TODO: Write your own notes here.

## Which parts I built with AI help

- TODO: Write your own notes here.

