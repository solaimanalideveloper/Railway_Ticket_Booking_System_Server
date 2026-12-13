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

Check replica-set readiness:

```bash
docker compose -f backend/docker-compose.yml ps
docker compose -f backend/docker-compose.yml exec mongo mongosh --quiet --eval \
  'const status = rs.status(); printjson({ set: status.set, state: status.myState }); if (status.set !== "rs0" || status.myState !== 1) quit(1)'
```

Start the API after MongoDB reports healthy:

```bash
npm run dev
```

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

## Deferred decisions

- Better Auth handler path, cookie/CSRF details, and dependencies are deferred
  until the API contract and integration requirements are confirmed.
- Seat persistence for the Server backend is selected as separate allocation
  documents in [ADR-0004](./adr/0004-seat-storage.md). Production booking logic
  remains unimplemented.
