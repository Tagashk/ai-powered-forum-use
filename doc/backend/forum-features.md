# Forum feature rollout

The incremental migrations `006_saved_content.sql` through `009_revision_history.sql` must be applied in order to each target MySQL database after inspecting and backing it up. They depend on the existing users, questions, answers, tags, and vote tables. Do **not** run the full rebuild schema as a migration: it drops existing data. Migrations are not applied automatically on startup.

## Reputation

An accepted answer earns 15 points; positive answer and question reactions earn 5 and 2 points respectively. Only one event per contribution and voter is counted; self-votes and self-acceptance earn no points. Vote removal, a change to a negative reaction, and acceptance removal or replacement deactivate the corresponding event. Current scores also exclude missing or moderated content, answers whose parent question is hidden, and votes that no longer exist. Previously earned badges remain awarded when scores fall. Migration 007 backfills existing accepted answers and positive votes and awards qualifying badges.

`GET /api/reputation/leaderboard` is public and paginated; `GET /api/reputation/me` requires authentication. The existing profile endpoint includes the signed-in user's score and badges.

## Saved content

All `/api/saved` routes require authentication and collections are private to their owner. Save and unsave via `PUT` and `DELETE /api/saved/bookmarks/:targetType/:targetId`, list via `GET /api/saved/bookmarks?page=&limit=`, and query status via `POST /api/saved/bookmarks/status` with an `items` array. Use `GET` and `POST /api/saved/collections`, `PATCH` and `DELETE /api/saved/collections/:collectionId`, and `GET`/`POST /api/saved/collections/:collectionId/items` to manage collections. Delete membership via `DELETE /api/saved/collections/:collectionId/items/:targetType/:targetId`. Types are `question` or `answer`. Moderated content and answers of hidden questions are excluded from lists.

## Following and feed

`GET /api/follows` returns the signed-in user's topic and developer settings. Follow/unfollow with `PUT`/`DELETE /api/follows/tags/:tagId` and `/api/follows/users/:userId`. `GET /api/feed?page=&limit=` lists currently visible questions from followed developers and topics, followed-developer questions first, then newest first. An empty set of follows produces an empty personalized feed; the regular question feed and search remain available.

## Revision history

Question and answer authors can list, compare, and restore their own visible content's revisions under `/api/questions/:questionHash/revisions` and `/api/answers/:answerId/revisions`. The `/:revisionId/compare?to=current` endpoint compares with the current version or another revision ID; `POST /:revisionId/restore` records the current version first and restores the selected version. Revisions start when this feature is deployed; prior overwritten content cannot be reconstructed. Question tags are versioned along with title and content; lifecycle-only changes are not. Hard deletion of an answer cascades to its revision history. Question embedding refresh is attempted after a restore and may independently fail.

## Analytics

See [admin-analytics.md](admin-analytics.md) for role restrictions, UTC date handling, metric definitions, and the optional MySQL integration test.
