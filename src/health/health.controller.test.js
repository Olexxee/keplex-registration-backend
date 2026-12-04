import test, { mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createReadinessHandler } from "./health.controller.js";

afterEach(() => mock.restoreAll());

const createResponse = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test("readiness returns ready when the database query succeeds", async () => {
  const database = { $queryRaw: async () => [{ "?column?": 1 }] };
  const response = createResponse();

  await createReadinessHandler(database)({ requestId: "request-123" }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { success: true, status: "ready" });
});

test("readiness returns a safe 503 when the database query fails", async () => {
  const database = {
    $queryRaw: async () => {
      throw Object.assign(new Error("postgres://user:secret@host/db"), { code: "P1001" });
    },
  };
  const response = createResponse();
  const logged = [];
  mock.method(console, "error", (entry) => logged.push(entry));

  await createReadinessHandler(database)({ requestId: "request-456" }, response);

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, { success: false, status: "not_ready" });
  assert.equal(logged.length, 1);
  assert.equal(logged[0].includes("secret"), false);
  assert.equal(logged[0].includes("request-456"), true);
});
