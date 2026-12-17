# Backend Documentation

## Scope

The backend service provides REST APIs for forum features and AI integrations.

## Main Directories

- `src/api/`: routes, controllers, services, validation
- `src/middleware/`: auth, validation, error middleware
- `db/`: schema and migration SQL
- `scripts/`: operational and maintenance utilities
- `uploads/`: stored uploaded assets (including RAG documents)

## API Domains

- `auth`
- `question`
- `answer`
- `chat`
- `rag`
- `admin`
- `report`
- `notification`

## Backend Conventions

- Route -> controller -> service separation
- Auth required for protected resources
- Validation and error translation done before response output
- SQL changes tracked through migration files

## Related Docs

- `../shared/environment-variables.md`
- `../shared/api-contracts.md`
- `../shared/setup-guide.md`
