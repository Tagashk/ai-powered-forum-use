# Architecture

## High-Level Design

The system follows a layered architecture:

- **Client Layer**: React SPA in `frontend/vite-project`
- **API Layer**: Express routing and middleware in `backend/src/api`
- **Domain Layer**: service modules implementing business logic
- **Data Layer**: MySQL schema + migration files under `backend/db`
- **AI Layer**: Gemini services for generation, embeddings, and RAG responses

## Backend Structure

- `backend/src/api/routes.js` mounts feature routes under `/api`
- Feature modules are organized by domain (`auth`, `question`, `answer`, `rag`, `chat`, `admin`, `report`, `notification`)
- Typical flow:
  1. Route validates/authenticates request
  2. Controller coordinates input/output handling
  3. Service performs business logic and DB operations

## Frontend Structure

- React pages in `frontend/vite-project/src/pages`
- Shared UI in `src/components`
- API integration in `src/services/*`
- Authentication state via context in `src/contexts`

## Data & RAG Flow

1. User uploads a PDF through authenticated RAG endpoint.
2. Backend validates and stores file in uploads directory.
3. Service extracts text, normalizes content, and chunks by page/range.
4. Embeddings are generated and stored with chunk metadata.
5. Query-time retrieval computes similarity and sends top context to generation model.
6. API returns grounded response and source references to client.

## Cross-Cutting Concerns

- **Authentication**: middleware-protected endpoints
- **Validation**: request validation handlers and schemas
- **Error Handling**: centralized error middleware and custom errors
- **Maintenance Scripts**: data repair and cleanup scripts in `backend/scripts`

## Deployment Shape

- Backend and frontend can be deployed independently.
- Frontend consumes backend API base URL via environment config.
- DB migrations/schema must be applied before runtime.
