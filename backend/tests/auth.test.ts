import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { seedDemoPassenger } from "../src/modules/auth/seed-passenger.js";

const mongoUri = process.env.MONGODB_TEST_URI;
const webOrigin = "http://localhost:3000";
const passengerEmails = new Set<string>();

if (mongoUri) {
  const parsedUri = new URL(mongoUri);
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(parsedUri.hostname) ||
    !["railwayx_test", "railwayx_auth_test"].includes(
      decodeURIComponent(parsedUri.pathname.slice(1)),
    ) ||
    parsedUri.searchParams.get("replicaSet") !== "rs0"
  ) {
    throw new Error(
      "MONGODB_TEST_URI must target a local railwayx_test database on rs0.",
    );
  }
}

let application: ReturnType<typeof createApp> | undefined;
let provisioningAuth: ReturnType<typeof createAuth> | undefined;
let database: NonNullable<typeof mongoose.connection.db>;

function getApplication(): ReturnType<typeof createApp> {
  if (!application) {
    throw new Error("The auth integration test app has not been initialized.");
  }
  return application;
}

async function seedPassenger(): Promise<{ email: string; password: string }> {
  if (!database || !provisioningAuth) {
    throw new Error("The auth integration test database is not initialized.");
  }

  const email = `auth-${randomUUID()}@example.test`;
  const password = randomBytes(18).toString("base64url");
  passengerEmails.add(email);
  await seedDemoPassenger(provisioningAuth, database, {
    name: "Integration Passenger",
    email,
    password,
  });
  return { email, password };
}

function cookieHeader(response: request.Response): string {
  const cookies = response.headers["set-cookie"];
  if (!Array.isArray(cookies)) {
    throw new Error("Expected Better Auth to issue a session cookie.");
  }
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe.skipIf(!mongoUri)("Better Auth passenger sessions", () => {
  beforeAll(async () => {
    if (!mongoUri) {
      throw new Error("MONGODB_TEST_URI is required.");
    }

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    const connectedDatabase = mongoose.connection.db;
    if (!connectedDatabase) {
      throw new Error("MongoDB connection is not ready.");
    }
    database = connectedDatabase;
    provisioningAuth = createAuth({
      database,
      mongoClient: mongoose.connection.getClient(),
      secret: randomBytes(32).toString("base64url"),
      baseUrl: "http://localhost:3001",
      webOrigin,
      allowSignUp: true,
    });
    const auth = createAuth({
      database,
      mongoClient: mongoose.connection.getClient(),
      secret: randomBytes(32).toString("base64url"),
      baseUrl: "http://localhost:3001",
      webOrigin,
    });
    application = createApp({ webOrigin, auth });
  }, 15_000);

  afterAll(async () => {
    if (database) {
      for (const email of passengerEmails) {
        const user = await database.collection("user").findOne({ email });
        if (user) {
          await database.collection("session").deleteMany({ userId: user._id });
          await database.collection("account").deleteMany({ userId: user._id });
          await database.collection("user").deleteOne({ _id: user._id });
        }
      }
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it("logs in with a verified passenger and never returns the session token", async () => {
    const passenger = await seedPassenger();
    const response = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send(passenger);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toMatchObject({
      email: passenger.email,
      emailVerified: true,
      role: "passenger",
      status: "active",
    });
    expect(response.body.data.sessionExpiresAt).toEqual(expect.any(String));
    expect(response.body).not.toHaveProperty("data.token");
    const cookies = response.headers["set-cookie"];
    expect(cookies).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^__Secure-railwayx\.session_token=.*;.*HttpOnly;.*Secure;.*SameSite=Lax/,
        ),
      ]),
    );
  });

  it("returns the same generic error for unknown users and wrong passwords", async () => {
    const passenger = await seedPassenger();
    const knownUserResponse = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send({ email: passenger.email, password: "incorrect-password" });
    const unknownUserResponse = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send({
        email: `missing-${randomUUID()}@example.test`,
        password: "incorrect-password",
      });

    expect(knownUserResponse.status).toBe(401);
    expect(unknownUserResponse.status).toBe(401);
    expect(knownUserResponse.body.error.code).toBe(
      unknownUserResponse.body.error.code,
    );
    expect(knownUserResponse.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(knownUserResponse.body.error.message).toBe(
      unknownUserResponse.body.error.message,
    );
  });

  it("returns 401 without a session and invalidates a logged-out session", async () => {
    const passenger = await seedPassenger();
    const anonymous = await request(getApplication()).get(
      "/api/v1/auth/session",
    );
    const login = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send(passenger);
    const cookie = cookieHeader(login);

    const authenticated = await request(getApplication())
      .get("/api/v1/auth/session")
      .set("Cookie", cookie);
    const logout = await request(getApplication())
      .post("/api/v1/auth/logout")
      .set("Origin", webOrigin)
      .set("Cookie", cookie);
    const repeatedLogout = await request(getApplication())
      .post("/api/v1/auth/logout")
      .set("Origin", webOrigin);
    const afterLogout = await request(getApplication())
      .get("/api/v1/auth/session")
      .set("Cookie", cookie);

    expect(anonymous.status).toBe(401);
    expect(authenticated.status).toBe(200);
    expect(authenticated.body.data.sessionExpiresAt).toBe(
      login.body.data.sessionExpiresAt,
    );
    expect(logout.status).toBe(204);
    expect(repeatedLogout.status).toBe(204);
    expect(afterLogout.status).toBe(401);
  });

  it("rejects unknown login fields", async () => {
    const response = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send({
        email: "passenger@example.test",
        password: "example-password",
        role: "admin",
      });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("does not leave a session for a disabled passenger", async () => {
    const passenger = await seedPassenger();
    const user = await database.collection("user").findOne({
      email: passenger.email,
    });
    if (!user) {
      throw new Error("The integration passenger was not stored.");
    }
    await database
      .collection("user")
      .updateOne({ _id: user._id }, { $set: { status: "disabled" } });

    const response = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send(passenger);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ACCOUNT_DISABLED");
    expect(
      await database.collection("session").countDocuments({
        userId: user._id,
      }),
    ).toBe(0);
  });

  it("rejects malformed JSON without returning an internal error", async () => {
    const response = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .set("Content-Type", "application/json")
      .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("rejects untrusted-origin logout without revoking the session", async () => {
    const passenger = await seedPassenger();
    const login = await request(getApplication())
      .post("/api/v1/auth/login")
      .set("Origin", webOrigin)
      .send(passenger);
    const cookie = cookieHeader(login);

    const logout = await request(getApplication())
      .post("/api/v1/auth/logout")
      .set("Origin", "https://attacker.example")
      .set("Cookie", cookie);
    const session = await request(getApplication())
      .get("/api/v1/auth/session")
      .set("Cookie", cookie);

    expect(logout.status).toBe(403);
    expect(logout.body.error.code).toBe("CSRF_ORIGIN_INVALID");
    expect(session.status).toBe(200);
  });

  it("does not expose signup, reset, or verification routes", async () => {
    for (const path of [
      "/api/v1/auth/sign-up/email",
      "/api/v1/auth/request-password-reset",
      "/api/v1/auth/send-verification-email",
    ]) {
      const response = await request(getApplication())
        .post(path)
        .set("Origin", webOrigin)
        .send({});
      expect(response.status).toBe(404);
    }
  });

  it("serves Better Auth through the Express 5 catch-all before JSON parsing", async () => {
    const response = await request(getApplication()).get(
      "/api/v1/auth/ok",
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
