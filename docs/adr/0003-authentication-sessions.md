# ADR-0003: Authentication and sessions

- **Status:** Integration deferred

## Decision

The project stack specifies Better Auth, but its API mount path, cookie/CSRF
configuration, and frontend/API origin arrangement must be confirmed before
installing or mounting the handler. No authentication flow is implemented by
the backend foundation.

## Verified integration notes

- Better Auth's [MongoDB adapter guide](https://www.better-auth.com/docs/adapters/mongo)
  documents the `@better-auth/mongo-adapter` package and requires a
  `MongoClient` to enable adapter transactions.
- The [Express integration guide](https://www.better-auth.com/docs/integrations/express)
  documents an Express 5 catch-all route ending in `*splat` and requires
  mounting the handler before body-parsing middleware.
- The [cookie guide](https://www.better-auth.com/docs/concepts/cookies)
  documents configurable cookie attributes; RailwayX cookie and CSRF behavior
  still requires project-level verification.
