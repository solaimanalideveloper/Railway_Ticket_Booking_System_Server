# ADR-0003: Authentication and sessions

- **Status:** Accepted
- **Decision date:** 2026-12-13

## Decision

Integrate Better Auth with its official MongoDB adapter, sharing the existing
Mongoose `MongoClient` and database. Better Auth owns the `user`, `session`,
`account`, and verification collections; application-domain access remains in
Mongoose.

The API exposes only passenger login, logout, session lookup, and Better Auth's
`/ok` health route. The login and logout endpoints retain RailwayX's public
paths and response contract. Public signup, password reset, and email
verification routes are not exposed. One verified passenger is provisioned
explicitly by the local seed command.

Use the seven-day server-side session with a host-only
`__Secure-railwayx.session_token` cookie configured `HttpOnly`, `Secure`,
`SameSite=Lax`, and `Path=/`. The opaque session token is never included in
response JSON.

Use Better Auth's trusted-origin and Fetch Metadata CSRF protections, plus
SameSite cookies. The API also validates origins on unsafe `/api/v1` requests
because direct `auth.api` calls do not run Better Auth's HTTP origin middleware.
There is no custom CSRF token endpoint or `X-CSRF-Token` header requirement.

## Implementation notes

- Configure Better Auth with `basePath: "/api/v1/auth"` and the exact frontend
  origin as a trusted origin.
- Mount the Express 5 `*splat` handler before global body parsing. Explicitly
  allow only `/ok` through that handler; custom RailwayX routes call Better
  Auth's server API methods.
- Map Better Auth's `signInEmail` and `signOut` methods to `/login` and
  `/logout`; provide `/session` for authenticated session lookup.
- Keep public signup disabled in the API instance. The standalone seed command
  may enable it only while provisioning the local demo passenger.
- The Mongo adapter stores IDs as BSON `ObjectId` values and returns their
  hexadecimal string representation, matching the project's identifier
  contract.
- Require `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`; do not commit secrets.

## Verification

The official [MongoDB adapter guide](https://www.better-auth.com/docs/adapters/mongo)
requires MongoDB 4.2+ and a `MongoClient` option to enable transactions. Its
peer dependency supports MongoDB driver 6 and 7; RailwayX uses the same
MongoDB 7 driver instance as Mongoose 9.

The [Express guide](https://www.better-auth.com/docs/integrations/express)
requires the Express 5 catch-all path to use `*splat` and to be mounted before
body parsers.

The [security guide](https://www.better-auth.com/docs/reference/security)
documents trusted-origin validation, Fetch Metadata checks, SameSite cookies,
and first-login CSRF protection. It does not provide a CSRF-token issuance
endpoint. Better Auth's [cookie guide](https://www.better-auth.com/docs/concepts/cookies)
documents secure-cookie configuration.

The [session guide](https://www.better-auth.com/docs/concepts/session-management)
documents the seven-day default expiration and one-day refresh interval; both
are set explicitly in RailwayX.
