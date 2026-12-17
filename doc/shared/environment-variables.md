# Environment Variables

This document lists expected environment variables for local development and deployment.

## Backend (`backend/.env`)

Common variables (verify exact names in code/config files):

- `PORT`: backend server port (default: `3777`)
- `NODE_ENV`: runtime mode (`development`, `production`)
- `TRUST_PROXY`: number of reverse proxies in front of the backend (set `1` on Hostinger) so per-IP rate limits see real client addresses; leave unset locally
- `DB_HOST`: database host
- `DB_PORT`: database port
- `DB_USER`: database username
- `DB_PASS`: database password
- `DB_NAME`: database name
- `JWT_SECRET`: JWT signing secret
- `JWT_EXPIRES_IN`: token expiration window
- `GEMINI_API_KEY`: API key for Gemini services
- `AVATAR_UPLOAD_DIR`, `RAG_UPLOAD_DIR`: folders for uploaded avatars and RAG PDFs (absolute, or relative to `backend/`; defaults `uploads/avatars` and `uploads/rag`). On hosts that replace the app folder on every deploy, point them outside it.
- `CLIENT_URL`: comma-separated exact HTTP(S) frontend origins for CORS, for example `http://127.0.0.1:5173,http://localhost:5173`. Entries must be serialized origins without paths, trailing slashes, credentials, query strings, fragments, or wildcards. When unset or blank, development (including an unset `NODE_ENV`) defaults to both local origins; every other mode, including production, requires an explicit nonempty valid list and fails on startup otherwise.
- `FRONTEND_URL`: frontend base URL used for email links; independent of `CLIENT_URL`.
- `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASS`, `TEST_DB_NAME`: explicit test-only MySQL connection settings. The test database name must end in `_test`; the host must be local and the user must be separate and non-root.
- `MESSAGING_MYSQL_TESTS`, `ANALYTICS_MYSQL_TESTS`, `REPUTATION_MYSQL_TESTS`: set to `1` to enable the respective MySQL tests. The `test:mysql` script enables all three.

## Frontend (`frontend/vite-project/.env`)

Vite variables are usually prefixed with `VITE_`.

- `VITE_API_BASE_URL`: optional backend base URL; development defaults to the Vite proxy to `http://localhost:3777`.
- `VITE_APP_NAME` (optional): app display name
- `VITE_ENABLE_CHATBOT` (optional): feature toggle

## Security Notes

- Never commit real secrets to source control.
- Use separate keys for development and production.
- Rotate API keys and JWT secrets if exposed.
- Prefer secret managers for production deployments.
- CORS only controls browser access, not authorization: requests without an `Origin` are permitted and still require authentication where applicable. Allowed browser origins receive no credential-sharing opt-in; bearer-token preflights use the default CORS methods and requested headers. Helmet adds security headers, while public avatar responses permit cross-origin embedding. Development disables HTTPS-upgrade headers so localhost HTTP continues to work; production keeps Helmet's HTTPS-related defaults.

## Validation Checklist

- Backend starts without config errors.
- Frontend can authenticate and call protected endpoints.
- RAG upload/query works when AI key is configured.
