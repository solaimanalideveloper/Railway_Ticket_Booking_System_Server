import { randomUUID } from "node:crypto";
import mongoose, { Schema } from "mongoose";
import { afterAll, describe, expect, it } from "vitest";

const mongoUri = process.env.MONGODB_TEST_URI;

if (mongoUri) {
  let parsedMongoUri: URL;
  try {
    parsedMongoUri = new URL(mongoUri);
  } catch {
    throw new Error("MONGODB_TEST_URI must be a local replica-set URI.");
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const databaseName = decodeURIComponent(parsedMongoUri.pathname.slice(1));
  if (
    !localHosts.has(parsedMongoUri.hostname) ||
    databaseName !== "railwayx_test" ||
    parsedMongoUri.searchParams.get("replicaSet") !== "rs0"
  ) {
    throw new Error(
      "MONGODB_TEST_URI must target local database railwayx_test on replica set rs0.",
    );
  }
}

const smokeSchema = new Schema(
  {
    runId: { type: String, required: true },
    name: { type: String, required: true },
  },
  { collection: "transaction_smoke" },
);
const SmokeRecord =
  mongoose.models.TransactionSmoke ??
  mongoose.model("TransactionSmoke", smokeSchema);

describe.skipIf(!mongoUri)("MongoDB transaction smoke test", () => {
  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it("commits Mongoose writes atomically", async () => {
    const runId = randomUUID();
    if (!mongoUri) {
      throw new Error("MONGODB_TEST_URI is required.");
    }
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await SmokeRecord.create(
          [
            { runId, name: "transaction-smoke-1" },
            { runId, name: "transaction-smoke-2" },
          ],
          { session, ordered: true },
        );
      });

      expect(await SmokeRecord.countDocuments({ runId })).toBe(2);
    } finally {
      await session.endSession();
      await SmokeRecord.deleteMany({ runId });
    }
  }, 15_000);

  it("rolls back every write when a transaction fails", async () => {
    const runId = randomUUID();
    if (!mongoUri) {
      throw new Error("MONGODB_TEST_URI is required.");
    }
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const session = await mongoose.startSession();
    try {
      await expect(
        session.withTransaction(async () => {
          await SmokeRecord.create(
            [
              { runId, name: "transaction-rollback-1" },
              { runId, name: "transaction-rollback-2" },
            ],
            { session, ordered: true },
          );
          throw new Error("Force transaction rollback.");
        }),
      ).rejects.toThrow("Force transaction rollback.");

      expect(await SmokeRecord.countDocuments({ runId })).toBe(0);
    } finally {
      await session.endSession();
      await SmokeRecord.deleteMany({ runId });
    }
  }, 15_000);
});
