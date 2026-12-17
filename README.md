# AI-Powered Forum

A question-and-answer community with built-in AI assistance. Users ask and answer questions, vote, follow topics and message each other. Gemini helps draft content and answers questions grounded in uploaded PDF documents (RAG).

## Features

- **Q&A**: post questions and answers, vote, comment, tag, and view revision history
- **AI assistant**: a chatbot widget and RAG answers based on uploaded PDF documents
- **Community**: user profiles, reputation and achievements, leaderboard, follows, bookmarks and collections
- **Private messaging**: one-to-one conversations with blocking and reporting
- **Moderation**: content reports, an admin dashboard with analytics, suspensions and bans, and an audit log
- **Accounts**: registration, email verification and password reset (via Brevo), with JWT authentication

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, Vite, React Router |
| Backend | Node.js, Express 5 |
| Database | MySQL 8 (data and vector embeddings) |
| AI | Google Gemini (text, chat and embeddings) |
| Testing | Node test runner (backend), Vitest (frontend), GitHub Actions |

## Getting started

**Prerequisites:** Node.js 20 or later, MySQL 8, and a Gemini API key.

### 1. Database

Create a database and load the schema:

```bash
mysql -u <user> -p <database_name> < backend/db/schema.sql
```

### 2. Backend

```bash
cd backend
cp .env.example .env   # then fill in your database login, JWT_SECRET and GEMINI_API_KEY
npm ci
npm run dev            # http://localhost:3777
```

### 3. Frontend

```bash
cd frontend/vite-project
npm install
npm run dev            # http://localhost:5173
```

The Vite dev server forwards `/api` requests to the backend, so no frontend configuration is needed.

## Running tests

```bash
cd backend && npm test                  # unit tests
cd frontend/vite-project && npm test    # frontend tests
```

MySQL integration tests need a separate test database. See the [setup guide](doc/shared/setup-guide.md#7-backend-tests).

## Project structure

```
backend/                 Express API
  src/api/               Feature modules (routes, controllers, services)
  db/schema.sql          Database schema
  test/                  Backend tests
frontend/vite-project/   React app
  src/pages/             Pages
  src/components/        Shared UI components
  src/services/          API clients
doc/                     Architecture, API contracts and setup guides
```

## Documentation

- [Architecture](doc/architecture.md)
- [API contracts](doc/shared/api-contracts.md)
- [Environment variables](doc/shared/environment-variables.md)
- [Setup guide](doc/shared/setup-guide.md)
- [Deploying to Hostinger](doc/deployment-hostinger.md)
- [Deploying to Railway and Vercel](doc/deployment.md)
