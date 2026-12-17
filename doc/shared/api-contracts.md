# API Contracts

Base URL: `/api`

This document is synced to the current backend route, validation, and controller code.

## Common Response Shape

Most successful responses follow this pattern:

```json
{
  "success": true,
  "message": "...",
  "data": {}
}
```

Some endpoints also return `meta`, `count`, `user`, `token`, `question`, `answers`, or top-level unread counters.

## Auth

### POST `/auth/register`

- Access: Public
- Body:

```json
{
  "firstName": "Jane",
  "lastName": "Doe",
  "email": "jane@example.com",
  "password": "StrongPass123"
}
```

- Validation:
  - `firstName`: string, min 3
  - `lastName`: string, min 3
  - `email`: valid email
  - `password`: min 6
- Success: `201`
- Success envelope:

```json
{
  "success": true,
  "message": "User registered successfully.",
  "user": {}
}
```

### POST `/auth/login`

- Access: Public
- Body:

```json
{
  "email": "jane@example.com",
  "password": "StrongPass123"
}
```

- Success: `200`
- Success envelope:

```json
{
  "success": true,
  "message": "Login successful.",
  "user": {},
  "token": "jwt"
}
```

### GET `/auth/current-user`

### GET `/auth/me`

- Access: Auth required
- Success: `200`

## Questions

All question endpoints require auth (`authenticateUser`).

### POST `/questions`

- Body:

```json
{
  "title": "How should I optimize this query?",
  "content": "I have a join over large tables..."
}
```

- Validation:
  - `title`: string, 5..255 chars
  - `content`: string, min 10 chars
- Success: `201`
- Notes:
  - Returns `data` as created question and `meta.embeddingStatus`.

### POST `/questions/draft-coach`

- Body: same fields as create question
- Success: `200`
- Returns draft feedback in `data`.

### GET `/questions`

- Query:
  - `search` (optional string)
  - `mine` (optional boolean-like: `true|false|1|0`)
- Success: `200`
- Returns `data` and `meta`.

### GET `/questions/search`

- Query:
  - `query` (required string, min 5)
  - `k` (optional int 1..20)
  - `threshold` (optional float 0..1)
- Success: `200`
- Returns semantic results in `data`, with query stats in `meta`.

### GET `/questions/:questionHash/similar`

- Params:
  - `questionHash`: 16-char hex
- Query:
  - `k` (optional int 1..20)
  - `threshold` (optional float 0..1)
- Success: `200`

### GET `/questions/:questionHash`

- Params:
  - `questionHash`: 16-char hex
- Success: `200`
- Envelope includes `question`, `answers`, and `answersMeta`.

## Answers

### POST `/answers`

- Access: Auth required
- Body:

```json
{
  "questionId": 123,
  "content": "Detailed answer text with at least 20 chars"
}
```

- Validation:
  - `questionId`: positive int
  - `content`: string, min 20 chars
- Success: `201`

### POST `/answers/assess-fit`

- Access: Auth required
- Body:

```json
{
  "questionHash": "abcdef1234567890",
  "answerText": "Candidate answer text"
}
```

- Validation:
  - `questionHash`: 16-char hex
  - `answerText`: string, min 20 chars
- Success: `200`

### GET `/answers`

- Access: Public
- Query:
  - `questionId` (required positive int)
  - `sortBy` (optional: `newest|oldest`)
- Success: `200`
- Returns `count` and `data`.

### GET `/answers/:answerId`

- Access: Public
- Params:
  - `answerId`: positive int
- Success: `200`

### PATCH `/answers/:answerId`

- Access: Auth required
- Body:

```json
{
  "content": "Updated answer body"
}
```

- Success: `200`

### DELETE `/answers/:answerId`

- Access: Auth required
- Success: `200`

### POST `/answers/:answerId/vote`

- Access: Auth required
- Body:

```json
{
  "vote": 1
}
```

- Validation:
  - `vote`: one of `-1`, `0`, `1`
- Success: `200`

### POST `/answers/:answerId/accept`

### DELETE `/answers/:answerId/accept`

- Access: Auth required
- Body:

```json
{
  "questionId": 123
}
```

- Success: `200`

### GET `/answers/:answerId/comments`

- Access: Public
- Success: `200`

### POST `/answers/:answerId/comments`

- Access: Auth required
- Body:

```json
{
  "content": "Comment text"
}
```

- Success: `201`

## Chat

All chat endpoints require auth.

### POST `/chat`

- Body:

```json
{
  "sessionId": 12,
  "message": "How does this feature work?",
  "history": [
    { "role": "user", "content": "Earlier question" },
    { "role": "assistant", "content": "Earlier answer" }
  ],
  "documentId": 4
}
```

- Validation:
  - `sessionId`: optional positive int
  - `message`: required string, 1..2000 chars
  - `history`: optional array, max 20, each item role/content validated
  - `documentId`: optional positive int
- Success: `200`

### GET `/chat/sessions`

- Query:
  - `includeArchived` (optional boolean)
- Success: `200`
- Returns `data` plus `meta.total`.

### GET `/chat/sessions/:sessionId/messages`

### PATCH `/chat/sessions/:sessionId`

### DELETE `/chat/sessions/:sessionId`

- Access: Auth required
- `sessionId`: positive int
- PATCH body:

```json
{
  "title": "New title",
  "isArchived": true
}
```

- Success: `200`

## RAG

All RAG endpoints require auth.

### POST `/rag/documents`

- Content-Type: `multipart/form-data`
- Form fields:
  - `file`: PDF file
- Success: `201`
- Multer error responses: `400` with `{ "msg": "..." }`

### GET `/rag/documents`

- Success: `200`

### GET `/rag/documents/:documentId`

### GET `/rag/documents/:documentId/file`

### GET `/rag/documents/:documentId/search`

### POST `/rag/documents/:documentId/query`

### POST `/rag/documents/:documentId/query/stream`

### DELETE `/rag/documents/:documentId`

- `documentId`: positive int

#### Search endpoint

- Route: `GET /rag/documents/:documentId/search`
- Query:
  - `query`: string, 2..1000 chars
  - `k`: optional int 1..20

#### Query endpoint

- Route: `POST /rag/documents/:documentId/query`
- Body:

```json
{
  "query": "Summarize chapter 2",
  "history": [{ "role": "user", "content": "What is chapter 1 about?" }]
}
```

- Validation:
  - `query`: string, 2..2000 chars
  - `history`: optional array, max 20

#### Streaming query endpoint

- Route: `POST /rag/documents/:documentId/query/stream`
- Response content type:
  - `application/x-ndjson; charset=utf-8`
- Stream event lines:

```json
{"type":"chunk","content":"..."}
{"type":"done","data":{}}
```

On streaming failure after headers:

```json
{ "type": "error", "message": "Streaming failed" }
```

## Private Messaging

All `/messages` endpoints require `Authorization: Bearer <token>`. Conversations are between two users; only participants can read a conversation or its messages, and only the sender can edit or delete a message. Missing conversations, nonmembers, and inaccessible messages return `404` with the generic message `Conversation or message not found`. There is no public or general moderator access to conversation threads; staff access to captured report evidence is described below. The client uses HTTP polling, not sockets, for updates.

All IDs are positive integers. Conversation and message IDs must be JavaScript-safe integers; user IDs are at most `2147483647`. Successful single-object endpoints return `{ success: true, data: ... }`; list endpoints return `{ success: true, data: [...], meta: ... }`. All return `200` except sending a message (`201`). Validation errors return `400`; unexpected messaging-service failures are masked as `503` with `Messaging is temporarily unavailable`.

Messaging writes share an in-memory, per-user limit of 60 requests per rolling minute per server process, including conversation creation, sending, marking read, blocking/unblocking, editing, and deleting. Exceeding it returns `429` and a `Retry-After` header in seconds.

### Conversation and message fields

- Conversation: `conversationId`, `otherUser` (`userId`, `firstName`, `lastName`, `avatarUrl`), `lastMessage` (message object or `null`), `unreadCount`, `messagingAvailable`, and `blockedByMe`.
- Message: `messageId`, `conversationId`, `senderId`, `content`, `createdAt`, `editedAt`, `deletedAt`, and `readAt`. Nullable values include `content` for deleted messages and timestamps not yet set.
- Message `content` must be a string with at least one non-whitespace character and at most 4,000 Unicode code points, counting the original string including whitespace. The server stores the supplied content rather than trimming it.

### POST `/messages/conversations`

- Body: `{ "userId": 123 }`, the other participant. Creates or returns the existing one-to-one conversation in `data`.
- Both accounts must be active, distinct, and not blocked in either direction. Failure returns `400` with the generic message `Messaging is unavailable for this user`; it does not disclose who blocked whom or why messaging is unavailable.

### GET `/messages/conversations`

- Query: `page` (1..100000, default 1), `limit` (1..100, default 25), and optional `search` (string, at most 100 characters; matches the other user's name).
- Returns conversation objects, ordered by most recently updated conversation, with `meta: { page, limit, hasMore }`.

### GET `/messages/conversations/:id`

- Returns the participant's conversation object in `data`.

### GET `/messages/conversations/:id/messages`

- Query: `limit` (1..100, default 25), optional `before` (positive safe message ID). Returns the newest page initially, or messages with IDs strictly less than `before`.
- Messages in each page are returned in ascending ID order. `meta` contains `{ limit, hasMore, nextBefore }`; pass `nextBefore` as `before` to fetch older messages. It is `null` when no older page exists. `page` is validated if supplied but is not used for message pagination.

### POST `/messages/conversations/:id/messages`

- Body: `{ "content": "Hello" }`; returns the created message in `data` with `201`. Sending requires both participants to be active and neither to have blocked the other; unavailable relationships use the same generic `400` response as conversation creation.
- A recipient `private_message` notification is created in the same transaction; if notification creation fails, the message is not committed.

### PATCH `/messages/conversations/:id/read`

- Marks the participant's incoming, non-deleted unread messages in the conversation as read and marks corresponding unread private-message notifications as read. Returns `data: { conversationId, read: true }`.

### PATCH `/messages/:messageId`

- Body: `{ "content": "Updated text" }`; same content validation as sending. Only the sender can edit a non-deleted message. Returns the updated message with `editedAt` set.

### DELETE `/messages/:messageId`

- Only the sender can delete a non-deleted message. This is a soft delete: content is cleared, `deletedAt` is set, and the message remains visible as a tombstone with `content: null`. Associated private-message notifications are marked read, not deleted. Repeated deletion or editing a deleted message returns `404`. Previously captured report evidence is a separate snapshot and is not erased by this operation.

### POST `/messages/block/:userId` and DELETE `/messages/block/:userId`

- Block or unblock the specified user; returns `data: { userId, blocked }`. Blocking prevents creation and sending in either direction but does not delete the conversation or its history. Unblocking removes only the caller's block; the other user's block, if any, still prevents messaging.
- `blockedByMe` reveals only the caller's own block. `messagingAvailable: false` can also mean the other user blocked the caller or is inactive; it does not identify the cause. Existing participants can still retrieve history and mark it read.

### GET `/messages/blocked-users`

- Lists users blocked by the caller, with `userId`, `firstName`, `lastName`, and `avatarUrl`. Query: `page` and `limit` as for conversation listing. Returns `meta: { page, limit, hasMore }`.

### GET `/messages/unread-count`

- Returns `data: { unreadCount }`, counting incoming unread, non-deleted private messages across the caller's conversations. This is distinct from the unread notification count.

### GET `/profile/:userId/public`

- Public, no authentication required. Returns `data` with `userId`, `firstName`, `lastName`, `avatarUrl`, and `bio`; missing or banned users return `404`. A public profile does not grant access to private conversations.

## Notifications

All notification endpoints require auth.

### GET `/notifications`

- Success: `200`
- Returns `{ success, data, unreadCount }`. Private-message notification entries include `private_message_id` and `conversation_id`, not the message content.

### GET `/notifications/unread-count`

- Success: `200`

### PATCH `/notifications/read-all`

### PATCH `/notifications/:notificationId/read`

- Success: `200`
- Notification read operations only update notification state; they do not set private messages' `readAt`. Use the conversation read endpoint for that. Consequently, notification unread counts and message unread counts can differ.

## Reports

All report endpoints require auth.

### POST `/report`

- Body:

```json
{
  "targetType": "question",
  "targetId": 123,
  "reason": "spam",
  "description": "Optional details"
}
```

- Success: `201`
- `targetType`: `question`, `answer`, `user`, or `private_message`; `targetId` must be a positive safe integer. `reason`: `spam`, `harassment`, `inappropriate`, `incorrect`, `duplicate`, or `other`. `description` is optional, trimmed and truncated to 1,000 characters.
- For a private message, include `conversationId` (a positive safe integer) and set `targetId` to the other participant's non-deleted message. For a user report, optionally include `conversationId` to capture private context; the target must then be the other participant. The reporter must belong to the conversation and cannot report their own message or themselves. `conversationId` is not valid for question or answer reports.
- A private report captures a separate evidence snapshot at submission: up to five non-deleted messages before and after the reported message, plus the message itself; a user report with conversation context captures up to the latest ten non-deleted messages. Each snapshot message has `messageId`, `senderId`, `content`, and `createdAt`; content is truncated to 2,000 characters and common email addresses and phone numbers are redacted. This is not a full conversation export or a guarantee that every sensitive detail is removed.
- Response `data` contains `reportId`, `targetType`, `targetId`, `reason`, `description`, and `status` (`pending`). Duplicate reports are rejected with `400`.

### GET `/report/mine`

- Success: `200`
- Returns the caller's reports in `data`, without private evidence snapshots.

### GET `/admin/reports/:reportId/private-evidence`

- Access: Authenticated moderator or admin only; `reportId` is a positive safe integer. No public evidence or general thread access is provided.
- Success: `200`, `Cache-Control: no-store`, and `{ success: true, data: { conversationId, messageId, capturedAt, context: { messages: [...] } } }`. `messageId` is `null` for a user report. Missing evidence returns `404`.
- Each successful evidence view requires a `private_evidence_viewed` audit record for the actor and report. The evidence read and audit write share a transaction; an audit failure prevents a successful response. The audit entry does not include message content.

## Admin

All admin endpoints require auth plus role checks.

- Admin only:
  - `GET /admin/overview`
  - `GET /admin/users`
  - `PATCH /admin/users/:userId/role`
  - `PATCH /admin/users/:userId/account-state`

- Moderator or admin:
  - `DELETE /admin/questions/:questionId`
  - `DELETE /admin/answers/:answerId`
  - `PATCH /admin/questions/:questionId/moderation`
  - `PATCH /admin/answers/:answerId/moderation`
  - `GET /admin/questions`
  - `GET /admin/answers`
  - `GET /admin/documents`
  - `GET /admin/reports`
  - `GET /admin/reports/:reportId/private-evidence`
  - `PATCH /admin/reports/:reportId/review`
  - `PATCH /admin/reports/:reportId`
  - `GET /admin/audit-logs`

- Success status: currently `200` across admin controllers.

## Error Handling Notes

- Validation failures are handled by middleware (`validationErrorHandler`), response shape may differ from business errors.
- Some file-upload errors return `{ "msg": "..." }` instead of a `success/error` envelope.
- Keep frontend error parsing tolerant to both envelope styles.

## Governance

- Update this file when changing any route, validator, or controller response shape.
- For stricter contract enforcement, generate and version an OpenAPI spec from these definitions.
