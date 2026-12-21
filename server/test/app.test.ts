import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

describe("createApp", () => {
  it("answers unknown API routes with 404", async () => {
    const response = await request(createApp()).get("/api/missing");
    expect(response.status).toBe(404);
  });
});
