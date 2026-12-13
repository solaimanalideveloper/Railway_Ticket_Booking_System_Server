import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("GET /health", () => {
  it("returns the documented liveness payload", async () => {
    const response = await request(
      createApp({ webOrigin: "http://localhost:3000" }),
    )
      .get("/health")
      .set("X-Correlation-ID", "health-test");

    expect(response.status).toBe(200);
    expect(response.headers["x-correlation-id"]).toBe("health-test");
    expect(response.body.data).toEqual({
      status: "ok",
      version: "0.1.0",
      uptimeSeconds: expect.any(Number),
    });
  });
});
