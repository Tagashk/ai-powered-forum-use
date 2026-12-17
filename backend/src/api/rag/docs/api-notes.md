# API Notes

This document summarizes the main API surfaces in this project, with detailed notes for RAG endpoints.

## Base Routing

- Server mounts all API routes under `/api`.
- Module mounting is defined in [backend/src/api/routes.js](backend/src/api/routes.js).

Main groups:

- `/api/auth`
- `/api/questions`
- `/api/answers`
- `/api/chat`
- `/api/rag`
- `/api/admin`
- `/api/report`
- `/api/notifications`

## RAG Endpoints

All RAG endpoints are authenticated. The router applies `authenticateUser` to the whole module.

Source: [backend/src/api/rag/routes/rag.routes.js](backend/src/api/rag/routes/rag.routes.js)

### 1) Upload PDF Document

- `POST /api/rag/documents`
- Content type: `multipart/form-data`
- File field name: `file`
- Middleware: Multer single upload (`ragPdfUpload.single("file")`)

Behavior:

- Saves PDF to disk.
- Creates `documents` row with status `processing`.
- Extracts text, chunks by page/paragraph, generates embeddings.
- Stores chunks and vectors, then marks document `ready`.
- On failure: marks document `failed` with an error message.

### 2) List My Documents

- `GET /api/rag/documents`
- Returns current user's documents sorted by newest first.

### 3) Get Document Metadata

- `GET /api/rag/documents/:documentId`
- Validation: `documentId` must be a positive integer.
- Returns document fields + `chunkCount`.

### 4) Get Original PDF File

- `GET /api/rag/documents/:documentId/file`
- Validation: `documentId`.
- Returns/streams the stored PDF.

### 5) Search Inside Document

- `GET /api/rag/documents/:documentId/search?query=...&k=...`
- Validation includes `documentId`, query text, and optional `k` bounds.
- Uses embedding similarity over stored chunk vectors.

### 6) Ask Question Against Document

- `POST /api/rag/documents/:documentId/query`
- Body: `query`, optional `history`.
- Returns generated answer and `sources` list.

### 7) Streamed Query

- `POST /api/rag/documents/:documentId/query/stream`
- Body: same as non-stream query.
- Streams answer tokens progressively.

### 8) Delete Document

- `DELETE /api/rag/documents/:documentId`
- Deletes document row (chunk/vector rows cascade by FK).
- Attempts to delete the physical PDF from disk.

## RAG Data Tables (MySQL)

Defined in [backend/db/schema.sql](backend/db/schema.sql):

- `documents`
- `document_chunks`
- `document_chunk_vectors`

## Validation and Error Notes

- RAG request validations are in [backend/src/api/rag/validation/rag.validation.js](backend/src/api/rag/validation/rag.validation.js).
- Multer upload errors are mapped in the RAG controller.
- Service layer throws typed errors (bad request, not found, unavailable) for consistent API behavior.
