# Backend foundation

The backend lives in `backend/` and is the `@railwayx/api` npm workspace.
The `frontend/` directory is unchanged.

## Local API and database

From the repository root:

```bash
npm install
cp backend/.env.example backend/.env
chmod 600 backend/.env
docker compose -f backend/docker-compose.yml up -d mongo
```

The Compose service runs a single-node MongoDB 8 replica set named `rs0`, stores
data in the named `railwayx_mongo_data` volume, and binds its port only to
`127.0.0.1`. Its health check initializes the replica set once and reports
healthy only when `rs0` has a primary. The API loads `backend/.env` and connects
through the existing `connectDatabase` function before listening.

`.env` is ignored by Git; `.env.example` contains only local, non-secret values.
Do not put production credentials in the example file or commit local env files.
The development MongoDB instance has no authentication; its loopback-only
binding is intentional. Do not expose this service or reuse this configuration
outside local development.

Set `BETTER_AUTH_URL` to the API origin and `WEB_ORIGIN` to the frontend origin.
Generate a unique `BETTER_AUTH_SECRET` with `openssl rand -base64 32` and store
it only in `backend/.env`. Set local `DEMO_PASSENGER_NAME`,
`DEMO_PASSENGER_EMAIL`, and `DEMO_PASSENGER_PASSWORD` values there; never use
real passenger data.

Check replica-set readiness:

```bash
docker compose -f backend/docker-compose.yml ps
docker compose -f backend/docker-compose.yml exec mongo mongosh --quiet --eval \
  'const status = rs.status(); printjson({ set: status.set, state: status.myState }); if (status.set !== "rs0" || status.myState !== 1) quit(1)'
```

Start the API after MongoDB reports healthy:

```bash
npm run seed:passenger --workspace @railwayx/api
npm run dev
```

The seed command creates or verifies the single local demo passenger. It is
disabled when `NODE_ENV=production`. The API shares Mongoose's MongoDB client
with Better Auth; it does not open a second database connection.

The passenger endpoints are `POST /api/v1/auth/login`,
`POST /api/v1/auth/logout`, and `GET /api/v1/auth/session`. Better Auth's
Express 5 `/api/v1/auth/*splat` handler is mounted before global JSON parsing.
Only the health endpoint is passed through the generic handler; public
registration, reset, and email-verification routes are not exposed. CSRF uses
Better Auth's trusted-origin and Fetch Metadata checks with `SameSite=Lax`
cookies; no custom CSRF token route or header is used.

Run API checks with:

```bash
npm run typecheck
npm test
```

The transaction integration test verifies both committed writes and rollback
of all writes after a failed transaction. It requires the local `rs0` replica
set and the isolated `railwayx_test` database:

```bash
MONGODB_TEST_URI='mongodb://127.0.0.1:27017/railwayx_test?replicaSet=rs0' \
  npm run test:integration --workspace @railwayx/api
```

Stop MongoDB without deleting data:

```bash
docker compose -f backend/docker-compose.yml down
```

Reset the local database by deleting its persisted volume (**destructive;
removes all local MongoDB data**):

```bash
docker compose -f backend/docker-compose.yml down --volumes
docker compose -f backend/docker-compose.yml up -d mongo
```

## Authentication

The auth adapter, seven-day session behavior, cookie configuration, origin-based
CSRF policy, endpoint mappings, and seed behavior are recorded in
[ADR-0003](./adr/0003-authentication-sessions.md).

## Deferred decisions

- Seat persistence for the Server backend is selected as separate allocation
  documents in [ADR-0004](./adr/0004-seat-storage.md). Production booking logic
  remains unimplemented.
