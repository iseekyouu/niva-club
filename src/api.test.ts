import { expect, test } from "bun:test";
import { handleApi } from "./api";

test("health endpoint confirms the API is available", async () => {
  const response = handleApi(new Request("http://localhost/api/health"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("unknown API endpoints return JSON with status 404", async () => {
  const response = handleApi(new Request("http://localhost/api/missing"));
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("health endpoint rejects methods other than GET", () => {
  const response = handleApi(new Request("http://localhost/api/health", { method: "POST" }));
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("GET");
});
