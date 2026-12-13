import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import mongoose, { Schema, Types, type Model } from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Strategy = "separate" | "embedded";
type SeatState = "available" | "held" | "booked";
type SeatOverride = {
  state?: SeatState;
  bookingKey?: string | null;
  expiresAt?: Date | null;
};
type SeatRecord = {
  seatNumber: number;
  state: SeatState;
  bookingKey: string | null;
  expiresAt: Date | null;
};
type AllocationRecord = SeatRecord & {
  tripId: Types.ObjectId;
  runId: string;
};
type ExperimentTripRecord = {
  _id: Types.ObjectId;
  runId: string;
  seats: SeatRecord[];
};
type ExperimentBookingRecord = {
  runId: string;
  tripId: Types.ObjectId;
  bookingKey: string;
  seatNumbers: number[];
};

const experimentUri = process.env.SEAT_STORAGE_EXPERIMENT_URI;

if (experimentUri) {
  let parsedUri: URL;
  try {
    parsedUri = new URL(experimentUri);
  } catch {
    throw new Error("SEAT_STORAGE_EXPERIMENT_URI must be a local MongoDB URI.");
  }

  if (
    !new Set(["localhost", "127.0.0.1", "[::1]"]).has(parsedUri.hostname) ||
    decodeURIComponent(parsedUri.pathname.slice(1)) !==
      "railwayx_seat_experiment" ||
    parsedUri.searchParams.get("replicaSet") !== "rs0"
  ) {
    throw new Error(
      "SEAT_STORAGE_EXPERIMENT_URI must target local database railwayx_seat_experiment on replica set rs0.",
    );
  }
}

class SeatUnavailableError extends Error {
  constructor() {
    super("One or more requested seats are unavailable.");
    this.name = "SeatUnavailableError";
  }
}

const allocationSchema = new Schema(
  {
    tripId: { type: Schema.Types.ObjectId, required: true },
    runId: { type: String, required: true },
    seatNumber: { type: Number, required: true, min: 1, max: 100 },
    state: {
      type: String,
      enum: ["available", "held", "booked"],
      required: true,
    },
    bookingKey: { type: String, default: null },
    expiresAt: { type: Date, default: null },
  },
  { collection: "seat_exp_allocations", versionKey: false },
);
allocationSchema.index(
  { tripId: 1, seatNumber: 1 },
  { unique: true, name: "trip_seat_unique_idx" },
);

const embeddedSeatSchema = new Schema(
  {
    seatNumber: { type: Number, required: true, min: 1, max: 100 },
    state: {
      type: String,
      enum: ["available", "held", "booked"],
      required: true,
    },
    bookingKey: { type: String, default: null },
    expiresAt: { type: Date, default: null },
  },
  { _id: false },
);

const tripSchema = new Schema(
  {
    runId: { type: String, required: true },
    seats: {
      type: [embeddedSeatSchema],
      required: true,
      validate: {
        validator: (seats: Array<{ seatNumber: number }>) =>
          seats.length === 100 &&
          new Set(seats.map(({ seatNumber }) => seatNumber)).size === 100 &&
          seats.every(({ seatNumber }) => seatNumber >= 1 && seatNumber <= 100),
        message: "A trip must contain exactly seats 1 through 100.",
      },
    },
  },
  { collection: "seat_exp_trips", versionKey: false },
);

const bookingSchema = new Schema(
  {
    runId: { type: String, required: true },
    tripId: { type: Schema.Types.ObjectId, required: true },
    bookingKey: { type: String, required: true, unique: true },
    seatNumbers: { type: [Number], required: true },
  },
  { collection: "seat_exp_bookings", versionKey: false },
);

const SeatAllocation =
  (mongoose.models.SeatExperimentAllocation as
    | Model<AllocationRecord>
    | undefined) ??
  mongoose.model<AllocationRecord>(
    "SeatExperimentAllocation",
    allocationSchema,
  );
const ExperimentTrip =
  (mongoose.models.SeatExperimentTrip as
    | Model<ExperimentTripRecord>
    | undefined) ??
  mongoose.model<ExperimentTripRecord>("SeatExperimentTrip", tripSchema);
const ExperimentBooking =
  (mongoose.models.SeatExperimentBooking as
    | Model<ExperimentBookingRecord>
    | undefined) ??
  mongoose.model<ExperimentBookingRecord>(
    "SeatExperimentBooking",
    bookingSchema,
  );

type Fixture = {
  tripId: Types.ObjectId;
  runId: string;
};

type AttemptResult = {
  ok: boolean;
  ms: number;
  error?: string;
};

function initialSeat(
  seatNumber: number,
  override: SeatOverride | undefined,
): {
  seatNumber: number;
  state: SeatState;
  bookingKey: string | null;
  expiresAt: Date | null;
} {
  return {
    seatNumber,
    state: override?.state ?? "available",
    bookingKey: override?.bookingKey ?? null,
    expiresAt: override?.expiresAt ?? null,
  };
}

async function seedFixture(
  strategy: Strategy,
  overrides: Map<number, SeatOverride> = new Map(),
): Promise<Fixture> {
  const tripId = new Types.ObjectId();
  const runId = randomUUID();
  const seats = Array.from({ length: 100 }, (_, index) =>
    initialSeat(index + 1, overrides.get(index + 1)),
  );

  if (strategy === "separate") {
    await SeatAllocation.insertMany(
      seats.map((seat) => ({ ...seat, tripId, runId })),
    );
  } else {
    await ExperimentTrip.create({ _id: tripId, runId, seats });
  }

  return { tripId, runId };
}

async function cleanFixture(fixture: Fixture): Promise<void> {
  await Promise.all([
    SeatAllocation.deleteMany({ tripId: fixture.tripId }),
    ExperimentTrip.deleteOne({ _id: fixture.tripId }),
    ExperimentBooking.deleteMany({ runId: fixture.runId }),
  ]);
}

async function reserveSeats(
  strategy: Strategy,
  fixture: Fixture,
  seatNumbers: number[],
  bookingKey: string = randomUUID(),
  options: { now?: Date; forceRollback?: boolean } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      if (strategy === "separate") {
        const result = await SeatAllocation.bulkWrite(
          seatNumbers.map((seatNumber) => ({
            updateOne: {
              filter: {
                tripId: fixture.tripId,
                seatNumber,
                $or: [
                  { state: "available" },
                  { state: "held", expiresAt: { $lte: now } },
                ],
              },
              update: { $set: { state: "held", bookingKey, expiresAt } },
            },
          })),
          { session },
        );
        if (result.modifiedCount !== seatNumbers.length) {
          throw new SeatUnavailableError();
        }
      } else {
        const eligibleSeatFilters = seatNumbers.map((seatNumber) => ({
          seats: {
            $elemMatch: {
              seatNumber,
              $or: [
                { state: "available" },
                { state: "held", expiresAt: { $lte: now } },
              ],
            },
          },
        }));
        const result = await ExperimentTrip.updateOne(
          { _id: fixture.tripId, $and: eligibleSeatFilters },
          {
            $set: {
              "seats.$[seat].state": "held",
              "seats.$[seat].bookingKey": bookingKey,
              "seats.$[seat].expiresAt": expiresAt,
            },
          },
          {
            arrayFilters: [{ "seat.seatNumber": { $in: seatNumbers } }],
            session,
          },
        );
        if (result.modifiedCount !== 1) {
          throw new SeatUnavailableError();
        }
      }

      await ExperimentBooking.create(
        [{ runId: fixture.runId, tripId: fixture.tripId, bookingKey, seatNumbers }],
        { session },
      );

      if (options.forceRollback) {
        throw new Error("Forced experiment rollback.");
      }
    });
  } finally {
    await session.endSession();
  }
}

async function readSeats(
  strategy: Strategy,
  fixture: Fixture,
): Promise<Array<{ seatNumber: number; state: SeatState; bookingKey: string | null }>> {
  if (strategy === "separate") {
    const records = await SeatAllocation.find({ tripId: fixture.tripId })
      .sort({ seatNumber: 1 })
      .lean();
    return records.map(({ seatNumber, state, bookingKey }) => ({
      seatNumber,
      state,
      bookingKey: bookingKey ?? null,
    }));
  }

  const trip = await ExperimentTrip.findById(fixture.tripId).lean();
  if (!trip) {
    throw new Error("Embedded experiment trip was not found.");
  }
  return trip.seats.map(({ seatNumber, state, bookingKey }) => ({
    seatNumber,
    state,
    bookingKey: bookingKey ?? null,
  }));
}

async function attempt(
  operation: () => Promise<void>,
): Promise<AttemptResult> {
  const started = performance.now();
  try {
    await operation();
    return { ok: true, ms: performance.now() - started };
  } catch (error) {
    return {
      ok: false,
      ms: performance.now() - started,
      error:
        error instanceof Error
          ? error.name === "SeatUnavailableError"
            ? "seat_conflict"
            : `${error.name}${"code" in error ? `:${String(error.code)}` : ""}`
          : "unknown_error",
    };
  }
}

function summarizeAttempts(
  results: AttemptResult[],
  wallMs: number,
): Record<string, number | Record<string, number>> {
  const latencies = results.map(({ ms }) => ms).sort((a, b) => a - b);
  const percentile = (fraction: number): number => {
    const value = latencies[Math.max(0, Math.ceil(latencies.length * fraction) - 1)];
    if (value === undefined) {
      throw new Error("Cannot summarize an empty concurrency run.");
    }
    return value;
  };
  const counts = results.reduce<Record<string, number>>((summary, result) => {
    const key = result.ok ? "success" : result.error ?? "unknown_error";
    summary[key] = (summary[key] ?? 0) + 1;
    return summary;
  }, {});

  return {
    ...counts,
    p50Ms: Number(percentile(0.5).toFixed(2)),
    p95Ms: Number(percentile(0.95).toFixed(2)),
    wallMs: Number(wallMs.toFixed(2)),
    operationsPerSecond: Number((results.length / (wallMs / 1000)).toFixed(2)),
  };
}

async function measureConcurrent(
  operations: Array<() => Promise<void>>,
): Promise<{ results: AttemptResult[]; summary: Record<string, unknown> }> {
  const started = performance.now();
  const results = await Promise.all(operations.map((operation) => attempt(operation)));
  const wallMs = performance.now() - started;
  return { results, summary: summarizeAttempts(results, wallMs) };
}

describe.skipIf(!experimentUri)(
  "seat-storage concurrency experiment",
  () => {
    beforeAll(async () => {
      if (!experimentUri) {
        throw new Error("SEAT_STORAGE_EXPERIMENT_URI is required.");
      }
      await mongoose.connect(experimentUri, { serverSelectionTimeoutMS: 10_000 });
      await Promise.all([
        SeatAllocation.init(),
        ExperimentTrip.init(),
        ExperimentBooking.init(),
      ]);
    }, 15_000);

    afterAll(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });

    it(
      "compares correctness and contention for both storage shapes",
      async () => {
        const report: Record<string, unknown> = {};

        for (const strategy of ["separate", "embedded"] as const) {
          const strategyReport: Record<string, unknown> = {};

          const sameSeatFixture = await seedFixture(strategy);
          try {
            if (strategy === "separate") {
              await expect(
                SeatAllocation.create({
                  tripId: sameSeatFixture.tripId,
                  runId: sameSeatFixture.runId,
                  seatNumber: 1,
                  state: "available",
                }),
              ).rejects.toMatchObject({ code: 11000 });
              strategyReport.uniqueCompoundIndex = "passed";
            }
            const sameSeat = await measureConcurrent(
              Array.from({ length: 32 }, (_, index) => () =>
                reserveSeats(
                  strategy,
                  sameSeatFixture,
                  [1],
                  `${sameSeatFixture.runId}-same-${index}`,
                ),
              ),
            );
            const sameSeatStates = await readSeats(strategy, sameSeatFixture);
            expect(sameSeat.results.filter(({ ok }) => ok)).toHaveLength(1);
            expect(sameSeat.results.filter(({ error }) => error === "seat_conflict"))
              .toHaveLength(31);
            expect(sameSeatStates.filter(({ state }) => state === "held"))
              .toHaveLength(1);
            expect(await ExperimentBooking.countDocuments({ runId: sameSeatFixture.runId }))
              .toBe(1);
            strategyReport.sameSeat32 = sameSeat.summary;
          } finally {
            await cleanFixture(sameSeatFixture);
          }

          const differentSeatsFixture = await seedFixture(strategy);
          try {
            const differentSeats = await measureConcurrent(
              Array.from({ length: 50 }, (_, index) => () =>
                reserveSeats(strategy, differentSeatsFixture, [index + 1]),
              ),
            );
            const differentSeatStates = await readSeats(strategy, differentSeatsFixture);
            expect(differentSeats.results.filter(({ ok }) => ok)).toHaveLength(50);
            expect(differentSeatStates.filter(({ state }) => state === "held"))
              .toHaveLength(50);
            expect(
              differentSeats.results.filter(
                ({ error }) => error && error !== "seat_conflict",
              ),
            ).toHaveLength(0);
            strategyReport.differentSeats50 = differentSeats.summary;
          } finally {
            await cleanFixture(differentSeatsFixture);
          }

          const allSeatsFixture = await seedFixture(strategy);
          try {
            const started = performance.now();
            await reserveSeats(
              strategy,
              allSeatsFixture,
              Array.from({ length: 100 }, (_, index) => index + 1),
            );
            const elapsedMs = performance.now() - started;
            const heldSeats = (await readSeats(strategy, allSeatsFixture)).filter(
              ({ state }) => state === "held",
            );
            expect(heldSeats).toHaveLength(100);
            expect(
              await ExperimentBooking.countDocuments({
                runId: allSeatsFixture.runId,
              }),
            ).toBe(1);
            strategyReport.reserve100Ms = Number(elapsedMs.toFixed(2));
          } finally {
            await cleanFixture(allSeatsFixture);
          }

          const partialFixture = await seedFixture(strategy, new Map([
            [2, { state: "held", bookingKey: "existing", expiresAt: new Date(Date.now() + 60_000) }],
          ]));
          try {
            await expect(
              reserveSeats(strategy, partialFixture, [1, 2]),
            ).rejects.toBeInstanceOf(SeatUnavailableError);
            const partialStates = await readSeats(strategy, partialFixture);
            expect(partialStates.find(({ seatNumber }) => seatNumber === 1)?.state)
              .toBe("available");
            expect(partialStates.find(({ seatNumber }) => seatNumber === 2)?.bookingKey)
              .toBe("existing");
            expect(await ExperimentBooking.countDocuments({ runId: partialFixture.runId }))
              .toBe(0);
            strategyReport.multiSeatAllOrNothing = "passed";
          } finally {
            await cleanFixture(partialFixture);
          }

          const expiryFixture = await seedFixture(strategy, new Map([
            [3, { state: "held", bookingKey: "expired", expiresAt: new Date(Date.now() - 1) }],
            [4, { state: "held", bookingKey: "active", expiresAt: new Date(Date.now() + 60_000) }],
          ]));
          try {
            await reserveSeats(strategy, expiryFixture, [3]);
            await expect(
              reserveSeats(strategy, expiryFixture, [4]),
            ).rejects.toBeInstanceOf(SeatUnavailableError);
            const expiryStates = await readSeats(strategy, expiryFixture);
            expect(expiryStates.find(({ seatNumber }) => seatNumber === 3)?.state)
              .toBe("held");
            expect(expiryStates.find(({ seatNumber }) => seatNumber === 3)?.bookingKey)
              .not.toBe("expired");
            expect(expiryStates.find(({ seatNumber }) => seatNumber === 4)?.bookingKey)
              .toBe("active");
            strategyReport.expiredHoldReclamation = "passed";
          } finally {
            await cleanFixture(expiryFixture);
          }

          const rollbackFixture = await seedFixture(strategy);
          try {
            await expect(
              reserveSeats(strategy, rollbackFixture, [5, 6], randomUUID(), {
                forceRollback: true,
              }),
            ).rejects.toThrow("Forced experiment rollback.");
            const rollbackStates = await readSeats(strategy, rollbackFixture);
            expect(
              rollbackStates.filter(
                ({ seatNumber, state }) =>
                  (seatNumber === 5 || seatNumber === 6) &&
                  state === "available",
              ),
            ).toHaveLength(2);
            expect(await ExperimentBooking.countDocuments({ runId: rollbackFixture.runId }))
              .toBe(0);
            strategyReport.transactionRollback = "passed";
          } finally {
            await cleanFixture(rollbackFixture);
          }

          report[strategy] = strategyReport;
        }

        console.log(`SEAT_STORAGE_EXPERIMENT ${JSON.stringify(report)}`);
        expect(Object.keys(report)).toEqual(["separate", "embedded"]);
      },
      120_000,
    );
  },
);
