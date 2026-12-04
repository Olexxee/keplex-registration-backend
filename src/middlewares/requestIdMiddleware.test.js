import test from "node:test";
import assert from "node:assert/strict";
import { requestIdMiddleware } from "./requestIdMiddleware.js";

test("assigns a server-generated request ID and returns it in the response header", () => {
  const req = { headers: { "x-request-id": "attacker-controlled" } };
  const headers = {};
  const res = { setHeader(name, value) { headers[name] = value; } };
  let nextCalled = false;

  requestIdMiddleware(req, res, () => { nextCalled = true; });

  assert.match(req.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(headers["X-Request-Id"], req.requestId);
  assert.notEqual(req.requestId, "attacker-controlled");
  assert.equal(nextCalled, true);
});
