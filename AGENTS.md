# AGENTS.md - RailwayX Server

## Source of Truth

- Read relevant files in `docs/` before implementation. Follow approved requirements
  and decisions; never invent business rules. Ask when requirements are unresolved.
- Never expose, log, or commit secrets or sensitive data.

## Stack and Structure

- Use Express 5, TypeScript, MongoDB with Mongoose, Better Auth, npm workspaces,
  Vitest, and Supertest.
- The backend for this workspace lives in `backend/`. Do not create another backend
  project or move it to a different layout.
- Keep backend code in `backend/src/`: routes, services/domain modules, middleware,
  models, configuration, jobs, and utilities. Keep tests in `backend/tests/`.
- Do not modify `frontend/` unless API integration explicitly requires it.
- Keep changes minimal and reuse existing project patterns and dependencies.

## API and Architecture

- Keep route handlers thin: validate input, call services, and format responses.
  Put business logic and workflows in services/modules.
- Enforce strict server-side validation for bodies, parameters, and queries. Reuse
  existing patterns and Mongoose schemas; do not add Zod or another validation library.
- Use Mongoose models and indexes for application database access. Do not use Prisma,
  PostgreSQL, raw MongoDB queries, unsanitized operators, or `$where`.
- Use Better Auth for authentication. Follow approved project decisions and verify
  unresolved integration details against relevant documentation before implementation.
- Protect booking, inventory, fare, and payment operations with documented
  authorization, ownership, consistency, and payment-verification requirements.
  Never trust client-provided prices, roles, booking state, or seat availability.

## TypeScript, Security, and Testing

- Use strict TypeScript and explicit types at module and API boundaries. Avoid `any`.
- Use kebab-case for files and folders, PascalCase for types, camelCase for values,
  and SCREAMING_SNAKE_CASE for environment variables.
- Read secrets only from environment variables; keep `.env` files uncommitted and use
  placeholders in `.env.example`.
- Add focused Vitest and Supertest coverage for critical changes, especially booking,
  payment, authorization, and data-integrity behavior.
- Run the smallest relevant lint, type-check, and test commands; report what ran.

