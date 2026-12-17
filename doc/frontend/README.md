# Frontend Documentation

## Scope

The frontend is a React + Vite single-page application that consumes backend APIs.

## Main Directories

- `src/pages/`: route-level screens (dashboard, auth, question detail, admin, etc.)
- `src/components/`: reusable UI and feature components
- `src/services/`: HTTP client wrappers grouped by domain
- `src/contexts/`: global state providers (authentication)
- `src/styles/`: shared style modules

## Frontend Responsibilities

- User authentication UX and route guarding
- Forum browsing and content creation flows
- RAG document management and AI response display
- Notification and moderation interfaces (where applicable)

## Integration Pattern

- Components and pages call domain service functions.
- Services isolate API endpoint details and payload transformation.
- Authentication context provides user/session state to the app.

## Related Docs

- `../shared/environment-variables.md`
- `../shared/api-contracts.md`
- `../shared/setup-guide.md`
