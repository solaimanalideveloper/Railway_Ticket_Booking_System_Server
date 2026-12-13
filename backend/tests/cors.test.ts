import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const allowedOrigin = "http://localhost:3000";
const app = createApp({ webOrigin: allowedOrigin });

describe("CORS", () => {
  it("allows the configured frontend origin with credentials", async () => {
    const response = await request(app)
      .get("/health")
      .set("Origin", allowedOrigin);

    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers["access-control-expose-headers"]).toContain(
      "X-Correlation-ID",
    );
  });

  it("does not grant CORS access to a different or null origin", async () => {
    for (const origin of ["https://untrusted.example", "null"]) {
      const response = await request(app).get("/health").set("Origin", origin);

      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });

  it("answers allowed preflight requests", async () => {
    const response = await request(app)
      .options("/api/v1/auth/session")
      .set("Origin", allowedOrigin)
      .set("Access-Control-Request-Method", "POST")
      .set(
        "Access-Control-Request-Headers",
        "content-type,x-correlation-id",
      );

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers["access-control-allow-headers"]).toContain(
      "Content-Type",
    );
    expect(response.headers["access-control-allow-headers"]).toContain(
      "X-Correlation-ID",
    );
    expect(response.headers["access-control-allow-headers"]).not.toContain(
      "X-CSRF-Token",
    );
  });
});
