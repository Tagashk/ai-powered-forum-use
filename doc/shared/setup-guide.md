# Setup Guide

## Prerequisites

- Node.js (LTS recommended)
- npm
- MySQL
- Gemini API key (for AI/RAG features)

## 1. Clone and Enter Project

```bash
git clone <your-repo-url>
cd ai-powered-forum-use
```

## 2. Backend Setup

```bash
cd backend
npm install
```

Create `backend/.env` with your local values (see `environment-variables.md`).

Initialize database:

- Apply `db/schema.sql` to create base tables.
- Apply any migration scripts under `db/migrations/`.

Start backend:

```bash
npm run dev
```

If your scripts differ, use the commands listed in `backend/package.json`.

## 3. Frontend Setup

```bash
cd ../frontend/vite-project
npm install
```

The Vite development server proxies `/api` to the backend at `http://localhost:3777` by default; no frontend environment file is required for this setup.

Start frontend:

```bash
npm run dev
```

## 4. Verify Local Integration

- Open frontend URL shown by Vite.
- Register/login successfully.
- Create a question and answer.
- Open RAG features and upload a PDF (if enabled).

## 5. Useful Backend Maintenance Scripts

From `backend/`:

- `npm run rag:cleanup:orphans`
- `npm run rag:backfill:page-ranges`

Run these when repairing inconsistent RAG file/vector metadata.

## 6. Troubleshooting

- Backend fails to start:
  - Check DB credentials and port usage.
  - Confirm required env vars are defined.
- Frontend cannot call API:
  - Verify `VITE_API_BASE_URL` and CORS configuration.
- RAG processing errors:
  - Confirm Gemini API key is valid.
  - Confirm upload directory is writable.

## 7. Backend tests

Run `npm test` from the backend directory for the standard suite. MySQL integration tests are skipped unless explicitly enabled.

For all MySQL integration tests, create a **dedicated local MySQL 8.0.16+ database** whose name ends in `_test`, and a separate non-root account granted privileges only on that database. Set `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASS`, and `TEST_DB_NAME` using test-only values (see the backend environment example), then run `npm run test:mysql` from the backend directory. Never point these settings at an application or production database. Tests create, alter, and drop isolated test tables. They fail closed when test settings are missing or unsafe.

The included GitHub Actions workflow runs the full suite against an ephemeral MySQL service. GitHub only discovers workflows when the application directory is the repository root; adjust the workflow's location and working directory if the repository has a different root.

## 8. Production Notes

- Use separate env files/secrets for production.
- Run migrations as part of deployment workflow.
- Serve frontend static build via CDN or web server.
- Keep backend behind HTTPS and proper reverse proxy.
- Set `CLIENT_URL` to the exact HTTPS frontend origin(s); never use wildcard origins. Configure `FRONTEND_URL` separately for email links.
- The in-memory report limiter applies per process; use a shared limiter before scaling to multiple backend instances.
