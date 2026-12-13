import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("unknown routes", () => {
  it("returns the NOT_FOUND error envelope", async () => {
    const response = await request(
      createApp({ webOrigin: "http://localhost:3000" }),
    ).get("/missing");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.headers["x-correlation-id"]).toEqual(expect.any(String));
  });
});
