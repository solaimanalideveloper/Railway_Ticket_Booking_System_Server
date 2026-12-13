# Backend foundation

The backend lives in `backend/` and is the `@railwayx/api` npm workspace.
The `frontend/` directory is unchanged.

## Local API and database

From the repository root:

```bash
npm install
docker compose -f backend/docker-compose.yml up -d mongo
cp backend/.env.example backend/.env
npm run dev
```

The MongoDB service is bound to localhost and initializes replica set `rs0`.
Keep `.env` private; `.env.example` contains local development values only.

Run API checks with:

```bash
npm run typecheck
npm test
```

The transaction smoke test runs separately and requires an explicit local
`MONGODB_TEST_URI` for the `railwayx_test` database on `rs0`:

```bash
MONGODB_TEST_URI='mongodb://127.0.0.1:27017/railwayx_test?replicaSet=rs0' \
  npm run test:integration --workspace @railwayx/api
```

## Deferred decisions

- Better Auth handler path, cookie/CSRF details, and dependencies are deferred
  until the API contract and integration requirements are confirmed.
- Seat persistence remains undecided. Do not add seat models or booking rules
  until the relevant domain/database requirements are documented.
