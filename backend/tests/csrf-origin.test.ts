import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const webOrigin = "http://localhost:3000";
const app = createApp({ webOrigin });

describe("API origin-based CSRF protection", () => {
  it("rejects state-changing requests from an untrusted browser origin", async () => {
    const response = await request(app)
      .post("/api/v1/example")
      .set("Origin", "https://attacker.example");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_ORIGIN_INVALID");
  });

  it("rejects cross-site requests without a trusted Origin", async () => {
    const response = await request(app)
      .post("/api/v1/example")
      .set("Sec-Fetch-Site", "cross-site");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_ORIGIN_INVALID");
  });

  it("allows same-origin mutations to continue through routing", async () => {
    const response = await request(app)
      .post("/api/v1/example")
      .set("Origin", webOrigin);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("leaves the signed PSP IPN route to provider-signature validation", async () => {
    const response = await request(app)
      .post("/api/v1/payments/sslcommerz/ipn")
      .set("Sec-Fetch-Site", "cross-site");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
