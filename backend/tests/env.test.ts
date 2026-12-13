import { describe, expect, it } from "vitest";
import { parseEnvironment } from "../src/config/env.js";

const validEnvironment = {
  PORT: "3001",
  MONGODB_URI: "mongodb://127.0.0.1:27017/railwayx?replicaSet=rs0",
  WEB_ORIGIN: "http://localhost:3000",
};

describe("parseEnvironment", () => {
  it("parses valid API configuration", () => {
    expect(parseEnvironment(validEnvironment)).toEqual({
      port: 3001,
      mongoUri: validEnvironment.MONGODB_URI,
      webOrigin: validEnvironment.WEB_ORIGIN,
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
});
