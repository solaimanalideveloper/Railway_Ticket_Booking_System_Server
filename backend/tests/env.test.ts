import { describe, expect, it } from "vitest";
import { parseEnvironment } from "../src/config/env.js";

const validEnvironment = {
  PORT: "3001",
  MONGODB_URI: "mongodb://127.0.0.1:27017/railwayx?replicaSet=rs0",
  WEB_ORIGIN: "http://localhost:3000",
  BETTER_AUTH_URL: "http://localhost:3001",
  BETTER_AUTH_SECRET: "a-test-secret-longer-than-thirty-two-characters",
};

describe("parseEnvironment", () => {
  it("parses valid API configuration", () => {
    expect(parseEnvironment(validEnvironment)).toEqual({
      port: 3001,
      mongoUri: validEnvironment.MONGODB_URI,
      webOrigin: validEnvironment.WEB_ORIGIN,
      betterAuthUrl: validEnvironment.BETTER_AUTH_URL,
      betterAuthSecret: validEnvironment.BETTER_AUTH_SECRET,
    });
  });

  it("rejects missing and malformed MongoDB configuration", () => {
    expect(() =>
      parseEnvironment({ ...validEnvironment, MONGODB_URI: undefined }),
    ).toThrow("MONGODB_URI must be set.");
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        MONGODB_URI: "https://db.example/railwayx",
      }),
    ).toThrow("MONGODB_URI must be a valid MongoDB connection URI.");
  });

  it("rejects out-of-range ports and non-origin frontend URLs", () => {
    expect(() =>
      parseEnvironment({ ...validEnvironment, PORT: "65536" }),
    ).toThrow("PORT must be an integer between 1 and 65535.");
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        WEB_ORIGIN: "http://localhost:3000/path",
      }),
    ).toThrow("WEB_ORIGIN must be an HTTP or HTTPS origin.");
  });

  it("requires a strong Better Auth secret and an explicit base URL", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        BETTER_AUTH_SECRET: "too-short",
      }),
    ).toThrow("BETTER_AUTH_SECRET must contain at least 32 characters.");
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        BETTER_AUTH_URL: undefined,
      }),
    ).toThrow("BETTER_AUTH_URL must be set.");
  });
});
