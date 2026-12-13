# RailwayX Demo v0 Backend Roadmap

**Status:** implementation plan only. No business features or frontend changes are
implemented by this document.

This plan applies to the existing `backend/` workspace in this repository. It
uses the approved project documents in the sibling Client repository as the
product and API source of truth; those documents are linked below and are not
copied here.

## Scope

Plan only these passenger-facing Demo v0 capabilities:

1. Passenger login and logout using server-side sessions.
2. Search and view published future trips.
3. Display availability for exactly 100 seats per trip.
4. Atomically hold selected seats for 10 minutes.
5. Create a booking with one passenger name per seat and a lead email.
6. Take payment through SSLCommerz sandbox and verify it server-side.
7. Issue and retrieve a digital demo ticket.

Registration is excluded: Demo v0 uses a preloaded, verified passenger. Staff
and Admin operations, including trip creation/publication, are excluded; seed
one published future trip for the demo. No real-money payment, email delivery,
QR payload, or passenger booking-history feature is planned here.

## Current baseline and UI/API mapping

- The Server API currently has its health route and backend foundation; the
  Demo v0 routes and domain models below are not implemented.
- `backend/src/server.ts` currently loads configuration, connects Mongoose,
  creates the Express app, and starts the listener. Keep this as startup
  orchestration; feature behavior belongs in modules/services.
- The Server's `frontend/` directory is not the active UI. The sibling Client
  repository contains the Next.js app, but its home page is currently a
  placeholder and has no passenger forms or API calls. The shared package
  currently exports only a health type.
- The UX document defines the intended screens and routes below. This is a
  future integration map, not a claim that those screens exist. No frontend
  changes are part of this plan.

| Intended passenger flow | API contract | Current UI status |
|---|---|---|
| Sign in / sign out | `POST /api/v1/auth/login`, `POST /api/v1/auth/logout` | No login form or session integration |
| Search and results | `GET /api/v1/trips` | No search form or results page |
| Trip detail and seat map | `GET /api/v1/trips/{tripId}`, `GET /api/v1/trips/{tripId}/seats` | No detail or seat-selection page |
| Passenger details and booking | `POST /api/v1/bookings` | No checkout form |
| Hosted sandbox payment | `POST /api/v1/bookings/{bookingId}/payment-sessions` | No payment handoff |
| Provider server-to-server notification | `POST /api/v1/payments/sslcommerz/ipn` | No UI; verified by the API |
| Provider return and booking state | `GET /api/v1/payments/sslcommerz/return`, then `GET /api/v1/bookings/{bookingId}` | No return or booking page |
| Digital ticket | `GET /api/v1/bookings/{bookingId}/ticket` | No ticket page |

Implement the existing API contract rather than inventing new routes. Booking
creation is also the seat-hold command; there is no separate hold endpoint.
`GET /api/v1/bookings` (booking history) is outside this plan's selected
features.

## Data models and persistence plan

Use Mongoose for RailwayX application-domain collections. Better Auth owns its
authentication collections through its supported MongoDB adapter; do not
duplicate those collections as Mongoose models.

| Model / collection | Planned data and constraints |
|---|---|
| Better Auth user/session | Preloaded verified user, passenger role, credentials and server-side session. Confirm adapter field/ID mapping before referencing the user from domain documents. No registration flow. |
| `Trip` | Existing documented fields: train name/number, origin/destination, UTC departure/arrival, integer `farePaisa`, and published status. Seed one future trip. Require exactly 100 distinct seat numbers, 1–100. Do not add trip-management operations. |
| `SeatAllocation` | One document per `(tripId, seatNumber)`, with available/held/booked state, booking reference, and `expiresAt`. Enforce unique `{ tripId: 1, seatNumber: 1 }`. The Server backend choice is recorded in [ADR-0004](./adr/0004-seat-storage.md). A hold is active only while `expiresAt > now`; TTL cleanup is not correctness. |
| `Booking` | Unique server-generated 8-character uppercase `bookingReference`; passenger and trip references; selected seat numbers; one name per seat; lead email; server-computed integer-paisa total; status and timestamps. Create the pending-payment booking and all seat holds atomically. |
| `Payment` | Booking reference, SSLCommerz transaction/reference, verified amount in paisa, BDT currency, provider method/outcome, and timestamps. Enforce idempotency on PSP transaction ID. Exact status vocabulary and retry/session policy need contract confirmation. |
| `Ticket` | Booking reference, unique ticket code, issue time, and ticket projection data. Enforce one ticket per confirmed booking. In Demo v0, `qrData` may be null; render the exact marker `DEMO – NOT VALID FOR TRAVEL`. |

Candidate indexes: trip search fields validated against actual query plans;
unique `{ tripId: 1, seatNumber: 1 }` for allocations; unique booking
reference; unique PSP transaction ID; and unique ticket code and booking ID.

## Implementation sequence

### 0. Resolve contract gates and prepare demo data

- Re-read the approved requirements and API contract before implementation.
- Reconcile the API/OpenAPI booking-reference text with the SRS resolution:
  random 8-character uppercase code, with collision retry.
- Verify the Better Auth Mongo adapter, API handler/mount mapping, session
  cookie settings, CSRF-token issuance, and server-side credential behavior.
- Plan startup and shutdown for Better Auth's required `MongoClient` alongside
  Mongoose; do not assume the existing Mongoose connection alone configures
  the Better Auth adapter.
- Confirm SSLCommerz sandbox account access, enabled methods, callback fields,
  signature verification procedure, and sandbox-only configuration guard.
- Prepare fixtures for one verified passenger and one published future trip
  with exactly 100 seats. Do not add Staff/Admin endpoints to create them.

**Gate:** do not implement auth callbacks, webhook verification, or a seat
schema while their required contract/behavior is still being guessed.

### 1. Passenger sessions

- Integrate Better Auth using its supported MongoDB adapter and the existing
  session-cookie contract: `httpOnly`, `Secure`, `SameSite=Lax`.
- Mount its Express handler before `express.json()` as required by the
  integration guide. Keep connection lifecycle in startup/configuration code.
- Map the documented login/logout routes to Better Auth without exposing
  provider-specific routes as a changed public contract.
- Require CSRF protection for state-changing session-authenticated requests.
- Allow credentialed CORS only from the configured frontend origin; never use a
  wildcard origin for cookie-based sessions.
- When frontend integration is approved, browser requests must include
  credentials so the session cookie is sent; that UI work is not part of this
  backend roadmap.
- Use the preloaded verified passenger; do not implement registration,
  verification, profile management, CAPTCHA, or rate limiting.

### 2. Trip search and availability

- Add Mongoose `Trip` read paths and thin public routes for search, detail, and
  seat availability.
- Search only published future trips by origin, destination, and a Dhaka
  calendar date. Return empty results as a successful empty collection.
- Report trip fields, fare in integer paisa, and availability with no passenger
  PII. Calculate remaining seats from booked seats and holds active at read
  time. Do not expose held/booked seats as available.

### 3. Booking and temporary holds

- Use the separate-allocation decision from [ADR-0004](./adr/0004-seat-storage.md);
  do not implement the embedded-seat alternative.
- Implement a booking service that strictly validates seat numbers, duplicate
  selections, passenger-name-to-seat correspondence, and lead email.
- Compute `totalPaisa = trip.farePaisa × selectedSeatCount`; reject unknown or
  client-controlled price, total, status, role, or passenger fields.
- Atomically create the pending-payment booking and all 1–100 seat holds with
  expiry at `now + 10 minutes`. Any unavailable seat rejects the whole request
  with no partial hold.
- On verified payment failure, release seats immediately. On abandonment,
  treat seats as available once the hold expires.

### 4. SSLCommerz sandbox payments

- Add a payment service and `PaymentProvider` boundary; keep provider details
  out of booking logic and route handlers.
- Start only a hosted sandbox checkout. The client must acknowledge the
  documented final-sale policy before payment-session creation; do not collect
  card or wallet credentials in RailwayX.
- Verify the signed IPN before trusting its fields. Compare transaction,
  booking reference, amount, currency, and status against stored records.
- Treat the browser return as navigation only: it never confirms payment.
  Only a valid IPN can confirm a booking.
- Make repeated IPNs idempotent on PSP transaction ID. Valid success with an
  active hold confirms seats and triggers exactly one ticket. Failure releases
  seats. Late success records `paid_after_expiry`, does not reclaim a seat or
  issue a ticket, and does not auto-refund.
- Enforce sandbox-only operation; never place real credentials in source or
  fixtures.

### 5. Digital ticket

- Issue one unique ticket only after the booking reaches `confirmed`.
- Return ticket data only to the booking owner; unavailable booking states
  return the documented ticket-unavailable error.
- Include trip, passenger, seat, fare, reference, and ticket-code details plus
  the exact `DEMO – NOT VALID FOR TRAVEL` marker.
- Keep ticket generation behind a provider/interface boundary. QR encoding is
  deferred; no QR payload or station verification is part of this plan.

### 6. End-to-end verification

- Run the complete passenger journey against a local MongoDB replica set and
  SSLCommerz sandbox: login → search → select seats → book → pay → return →
  retrieve ticket.
- Confirm the return page remains pending until IPN confirmation and that
  duplicate callbacks do not create duplicate state transitions or tickets.
- Reconcile implemented paths and response/error shapes with the approved
  OpenAPI contract. Frontend API integration is a separate task and must not
  be mixed into this backend implementation.

## Service boundaries

| Module | Responsibility |
|---|---|
| `auth` | Better Auth configuration, login/logout integration, session and CSRF handling. No registration. |
| `trips` | Search, detail, and availability queries for published future trips. |
| `bookings` | Input validation, server-side totals, atomic seat claims, hold expiry and booking state transitions. |
| `payments` | Hosted session creation, SSLCommerz adapter, signature verification, idempotent IPN processing, and late/failure outcomes. |
| `tickets` | Ticket issuance after confirmation, owner authorization, ticket retrieval, and required demo marker. |
| Routes | Parse and validate HTTP input, call services, map service outcomes to the documented response/error envelope. Keep business rules out of routes. |

Use existing project patterns and Mongoose schema validation/indexes; do not add
Zod or another validation library. Keep payment, booking, and seat state changes
server-controlled.

## Dependencies

| Dependency | Current state / plan |
|---|---|
| Express 5, TypeScript, Mongoose, CORS, Helmet, dotenv | Already present in `backend/`; reuse. |
| Vitest and Supertest | Already present in `backend/`; use for focused unit and API tests. |
| Better Auth and MongoDB adapter | `better-auth` and `@better-auth/mongo-adapter` are not present. Add after confirming supported versions, adapter configuration, handler mapping, cookies, and CSRF behavior. Declare the MongoDB driver directly if required by the adapter's peer dependencies. |
| SSLCommerz integration | No provider package selected. Verify the supported sandbox integration first; choose a maintained SDK only if justified, otherwise use the existing Node runtime's HTTP client behind `PaymentProvider`. No live credentials. |
| Frontend API client | No API client is present in the Client app. Future integration can use native `fetch`; no additional frontend dependency is required by this backend plan. |

## Required tests

Use real MongoDB replica-set integration tests for transaction and concurrency
behavior; mocks alone do not prove seat correctness.

- **Authentication:** valid login issues the documented cookie; invalid
  credentials are generic; logout invalidates the session; protected requests
  fail after logout; CSRF failures do not process mutations; no registration
  endpoint is introduced.
- **Search/availability:** only published future trips match; Dhaka calendar
  date boundaries are correct; empty results succeed; draft/past trips are
  hidden; no PII is returned; held/booked/expired seats and counts are correct.
- **Booking:** reject 0 or >100 seats, duplicates, out-of-range seats, missing
  or mismatched passenger names, invalid lead email, and unknown fields. Verify
  server-calculated totals, one all-or-nothing 10-minute hold, exact expiry
  behavior, and no client-controlled price or state.
- **Concurrency:** competing same-seat requests produce exactly one winner;
  overlapping multi-seat requests never partially claim; disjoint requests,
  1-seat and 100-seat requests, expiry/reclaim races, and transaction abort or
  recovery paths match the selected storage design.
- **Payments:** sandbox-only guard; hosted-session creation requires policy
  acknowledgement; bad signatures and amount/currency mismatches do not
  confirm; valid IPN confirms once; duplicate IPNs are idempotent; failure
  releases immediately; abandonment releases at expiry; late success records
  `paid_after_expiry` without double allocation, ticket, or auto-refund; browser
  return alone never confirms.
- **Tickets:** one ticket per confirmed booking, no ticket for pending/failed/
  expired/`paid_after_expiry`, owner-only access, unique ticket constraints,
  null QR accepted, and exact demo-marker text.
- **End-to-end:** the complete sandbox journey succeeds; delayed IPN remains
  pending until authoritative confirmation; duplicate IPN yields one ticket.

No Staff/Admin authorization or operations tests are included in this roadmap.

## Unresolved decisions and contract risks

### Seat storage decision — accepted

The focused local replica-set experiment selected separate
`SeatAllocation` documents with a unique `{ tripId, seatNumber }` index for
this Server backend. See [ADR-0004](./adr/0004-seat-storage.md) for the
methodology, measured results, and remaining requirement for production-
representative load testing.

### Other decisions to resolve before the affected phase

- **Better Auth:** handler mount/contract mapping, adapter ID representation,
  cookie name, CSRF token route, and session details. The API requires
  `X-CSRF-Token`; its issuance route is unresolved.
- **SSLCommerz:** enabled sandbox methods and exact callback/signature fields
  and algorithm. The API intentionally leaves provider payload fields open
  until sandbox verification.
- **Trip search:** origin/destination representation and matching semantics,
  exact “future” cutoff in Asia/Dhaka, stable result ordering, and availability
  consistency window.
- **Booking reference:** SRS resolves this to a random 8-character uppercase
  code, but API.md/OpenAPI still mark the format unresolved. Reconcile the
  contract before implementation.
- **Late payment:** `paid_after_expiry` is required in Demo v0 and is flagged
  for Admin review by the source requirements. This plan has no Admin
  operations; passenger-facing messaging and operational handling remain
  outside scope. Never auto-refund or allocate a seat twice.
- **Ticket:** QR payload is deferred; the ticket code and demo marker are the
  v0 deliverable.
- **Payment persistence:** exact status names, multiple payment-session
  attempts, and failed/duplicate session reuse policy need confirmation from
  the approved API/provider contract.

## Out of scope

Staff/Admin roles or screens, trip creation/publication APIs, registration,
email/OTP, rate limiting/CAPTCHA, booking history, cancellation/refunds,
email delivery, production/live payments, QR ticket verification, and frontend
implementation.

## Source documents

- [PROJECT.md](../../Railway-Ticket-Booking-System-Client/docs/PROJECT.md) §5.1
- [SRS.md](../../Railway-Ticket-Booking-System-Client/docs/requirements/SRS.md)
- [DOMAIN.md](../../Railway-Ticket-Booking-System-Client/docs/DOMAIN.md)
- [ARCHITECTURE.md](../../Railway-Ticket-Booking-System-Client/docs/ARCHITECTURE.md)
- [DATABASE.md](../../Railway-Ticket-Booking-System-Client/docs/DATABASE.md)
- [API.md](../../Railway-Ticket-Booking-System-Client/docs/API.md) and
  [openapi.yaml](../../Railway-Ticket-Booking-System-Client/docs/openapi.yaml)
- [QUALITY.md](../../Railway-Ticket-Booking-System-Client/docs/QUALITY.md)
- [UX.md](../../Railway-Ticket-Booking-System-Client/docs/UX.md), including
  its Demo v0 page-to-endpoint mapping
- [Client frontend page](../../Railway-Ticket-Booking-System-Client/apps/web/src/app/page.tsx)
- [Server foundation notes](./BACKEND-FOUNDATION.md)
- [Authentication integration ADR](./adr/0003-authentication-sessions.md)
