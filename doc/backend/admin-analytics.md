# Admin analytics

`GET /api/admin/analytics?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` requires a valid bearer token and the current moderator or admin role. Both dates are required, inclusive UTC calendar dates, in order, and limited to 365 days. The query uses a half-open interval ending at midnight after `endDate`. The endpoint returns aggregates only: range, totals, zero-filled daily counts, and up to ten topics; it never returns user IDs or individual content.

- **New users:** accounts created on each UTC day, including accounts currently suspended or banned. Physically deleted accounts cannot be counted.
- **Active authors:** distinct authors of currently visible questions or currently visible answers whose parent question is currently visible, created within the selected period. This measures posting, not logins or visits. Daily distinct counts can overlap; the range total is separately deduplicated.
- **Questions and answers:** creation-date trends for currently visible questions and currently visible answers with currently visible parents. Moderation changes and physical deletion can change historical counts.
- **Unanswered:** currently visible questions created within the range with no currently visible answer at query time. Answers from any date count, so this is not a historical snapshot.
- **Popular topics:** the ten tags attached to the most currently visible questions created in the range, ordered by count then name. A question with multiple tags contributes once to each tag; untagged questions do not contribute.

MySQL `TIMESTAMP` values are read using a UTC session on a checked-out connection, whose previous timezone is restored before reuse. Data reflects current database state, not an immutable event history; the separate aggregation queries are not a transactional snapshot.

The backend analytics tests include an opt-in MySQL integration case enabled by `ANALYTICS_MYSQL_TESTS=1`. It uses temporary tables on a dedicated connection and requires permission to create them; the standard test run skips that case when no test database is configured.
