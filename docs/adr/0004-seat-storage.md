# ADR-0004: Store seat allocations as separate documents

- **Status:** Accepted for the Server backend
- **Date:** 2026-12-13

## Context

Each trip has exactly 100 seats. A booking must reserve 1–100 available seats
atomically, reject overlapping holds, and reclaim holds when `expiresAt <= now`.
The alternatives were:

- **A:** one `SeatAllocation` document per `(tripId, seatNumber)`, protected by
  a unique compound index.
- **B:** 100 seat subdocuments embedded in the `Trip` document.

The experiment is a test-only prototype, not a production booking module. Both
prototypes updated seat state and inserted an experiment booking in a Mongoose
transaction. A used conditional `bulkWrite`; B used one conditional Trip update
with array filters.

## Experiment method

- MongoDB `8.0.40`, single-node `rs0` replica set; Podman `6.2.1`, rootless on
  Linux x86_64; Node.js `v26.14.0`, Mongoose `9.13.4`.
- Ran three independent trials per storage option. Each trial included 32
  concurrent attempts for one seat, 50 concurrent one-seat bookings on distinct
  seats, and one 100-seat booking. Reported latencies are per-request p50/p95
  across each batch; throughput is completed attempts divided by batch wall
  time. Times are local prototype measurements, not production SLOs.
- The measurements below are from a rerun against a fresh disposable replica
  set on 2026-12-13; they supersede the earlier trial results.
- Also tested the unique index, full 100-seat reservation, a multi-seat request
  containing an unavailable seat, expired and active hold behavior, and
  transaction rollback after seat and booking writes.
- Test harness: `backend/tests/seat-storage-experiment.test.ts`.

## Results

Median across the three trials:

| Scenario | A: separate allocation docs | B: seats embedded in Trip |
|---|---:|---:|
| 32 same-seat attempts | 1 success, 31 conflicts; p50 156.12 ms, p95 164.81 ms | 1 success, 31 conflicts; p50 86.36 ms, p95 96.87 ms |
| 50 different-seat attempts | 50 successes; p50 110.83 ms, p95 179.63 ms; 276.16 ops/s | 50 successes; p50 516.40 ms, p95 848.65 ms; 43.75 ops/s |
| Atomic 100-seat reservation | 37.15 ms | 27.66 ms |

Both options passed all correctness checks in every trial:

- No same-seat double allocation; every one of 50 disjoint-seat requests
  succeeded.
- The 100-seat request held all seats. A partial multi-seat request left no
  partial allocation or booking.
- An expired hold was reclaimed; an unexpired hold remained unavailable.
- A forced transaction failure left neither seat changes nor a booking.
- A's duplicate `(tripId, seatNumber)` insert failed with MongoDB duplicate-key
  error `11000`.

## Decision

Choose **A: separate `SeatAllocation` documents** for the Server backend.

The 50-way disjoint-seat workload had about 6.3x the measured throughput of B
(276.16 vs. 43.75 ops/s) and about 4.7x lower p95 latency (179.63 vs. 848.65
ms). This is the clearest contention difference: independent seats can be
written independently, while every B request contends on the same Trip
document. A's 100-seat reservation was 9.49 ms slower at the median in this
local experiment; both options completed it in under 40 ms. No booking latency
SLO is defined in the approved requirements.

The faster same-seat and 100-seat timings for B do not outweigh its substantially
poorer disjoint-seat contention in this measured workload. Re-run a production-
representative load test before launch; these local results are not a capacity
claim.

## Consequences

- Create exactly one allocation document for each seat numbered 1–100 per trip
  and enforce unique `{ tripId: 1, seatNumber: 1 }`.
- Claim all requested allocation documents and write the booking in one
  replica-set transaction. Use conditional updates that allow `available` or
  `held` with `expiresAt <= now`; abort the whole transaction if any seat is
  unavailable.
- Use a conditional bulk write for multi-seat claims, check that every
  requested allocation matched, and preserve the transaction rollback
  guarantee. TTL cleanup remains non-authoritative.
- Continue to require replica-set transactions. The experiment does not
  implement booking, payment, or ticket behavior.
- The approved Client `DATABASE.md` still marks storage unresolved. This ADR
  records the decision for the Server implementation; synchronize the source
  document before any Client-side implementation.

## Reproduction

With port `27017` free, start and initialize a disposable local replica set:

```bash
podman run --detach --name railwayx-seat-spike \
  --publish 127.0.0.1:27017:27017 \
  --volume railwayx-seat-spike-data:/data/db \
  docker.io/library/mongo:8.0 mongod --replSet rs0 --bind_ip_all
podman exec railwayx-seat-spike mongosh --quiet --eval \
  "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })"
podman exec railwayx-seat-spike mongosh --quiet --eval \
  'while (rs.status().myState !== 1) sleep(500)'
```

Run the experiment:

```bash
SEAT_STORAGE_EXPERIMENT_URI='mongodb://127.0.0.1:27017/railwayx_seat_experiment?replicaSet=rs0' \
  npm run test --workspace @railwayx/api -- tests/seat-storage-experiment.test.ts --reporter=verbose
```

The test rejects non-local URIs and any database other than
`railwayx_seat_experiment`. Stop and remove the disposable resources after the
run:

```bash
podman stop railwayx-seat-spike
podman rm railwayx-seat-spike
podman volume rm railwayx-seat-spike-data
```
