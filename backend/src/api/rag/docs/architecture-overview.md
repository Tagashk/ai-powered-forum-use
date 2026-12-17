# Architecture Overview

This document summarizes the current high-level architecture of the forum app, with emphasis on the RAG flow.

## System Shape

- Frontend: React + Vite app under `frontend/vite-project`.
- Backend: Express API under `backend`.
- Database: MySQL tables defined in [backend/db/schema.sql](backend/db/schema.sql).
- AI provider: Gemini (`@google/genai`) for embeddings and text generation.

## Request Flow (General)

1. Frontend page or component calls a service function in `src/services/*`.
2. Service calls backend endpoint through the shared API client.
3. Backend route forwards to controller.
4. Controller calls service layer.
5. Service layer runs validations/business logic and DB/file operations.
6. Response is returned to frontend and rendered in UI.

## RAG Flow

### Upload and Index

1. User uploads PDF from frontend.
2. Backend receives file via Multer (`rag.uplode.config.js`).
3. PDF text extracted using `pdf-parse`.
4. Text normalized and split into page-aware chunks.
5. Embedding generated per chunk.
6. Persisted into:
   - `documents`
   - `document_chunks`
   - `document_chunk_vectors`

### Retrieval and Answering

1. User asks question for a document.
2. Query embedding is generated.
3. Candidate chunks loaded from DB.
4. Cosine similarity ranks chunks.
5. Top chunks passed to RAG prompt builder.
6. Gemini returns grounded answer with source references.

## Ownership and Access Rules

- All RAG routes require authenticated user.
- Document fetch/search/query/delete is restricted to owner via `document_id + user_id` checks.

## Operational Scripts

Maintenance scripts are in `backend/scripts`:

- `backfill-rag-page-ranges.js`: repairs/rebuilds chunks with page ranges.
- `cleanup-rag-orphans.js`: marks or deletes DB records whose PDF file is missing.

## Frontend Integration Points

- RAG service methods are in `frontend/vite-project/src/services/rag/rag.service.js`.
- Main RAG UI page is `frontend/vite-project/src/pages/RagDocuments/RagDocuments.jsx`.
- Chat widget also consumes RAG document list in `frontend/vite-project/src/components/ChatbotWidget/ChatbotWidget.jsx`.

## Future Improvements

- Add formal API contract (OpenAPI) for stable integration.
- Centralize prompt templates into dedicated files.
- Add architecture decision records (ADR) for major design choices.
