import assert from "node:assert/strict";
import test from "node:test";
import { csrfProtection } from "./csrfProtection.js";
import { ForbiddenError } from "../classes/errorClasses.js";

const invoke = ({ method = "POST", path = "/api/admin/action", headers = {}, cookies = {} } = {}) => {
  let nextCalls = 0;
  const req = { method, path, headers, cookies };
  const next = () => { nextCalls += 1; };
  return {
    run: () => csrfProtection(req, {}, next),
    get nextCalls() { return nextCalls; },
  };
};

test("allows cookie-authenticated mutations from the configured production origin", () => {
  const request = invoke({
    headers: { origin: "https://kpxacademy.com.ng" },
    cookies: { keplex_access_token: "opaque-cookie" },
  });
  request.run();
  assert.equal(request.nextCalls, 1);
});

test("rejects cookie-authenticated mutations from an untrusted origin", () => {
  const request = invoke({
    headers: { origin: "https://attacker.example" },
    cookies: { keplex_access_token: "opaque-cookie" },
  });
  assert.throws(request.run, ForbiddenError);
  assert.equal(request.nextCalls, 0);
});

test("uses an allowed Referer when Origin is absent", () => {
  const request = invoke({
    headers: { referer: "https://kpxacademy.com.ng/admin/orders" },
    cookies: { keplex_access_token: "opaque-cookie" },
  });
  request.run();
  assert.equal(request.nextCalls, 1);
});

test("rejects cookie-authenticated mutations when neither Origin nor Referer is present", () => {
  const request = invoke({
    cookies: { keplex_refresh_token: "opaque-cookie" },
  });
  assert.throws(request.run, ForbiddenError);
});

test("requires a trusted origin for login, refresh, and logout cookie endpoints", () => {
  for (const path of ["/api/auth/login", "/api/auth/refresh", "/api/auth/logout"]) {
    const request = invoke({ path });
    assert.throws(request.run, ForbiddenError);
  }
});

test("does not block bearer-only non-browser API mutations", () => {
  const request = invoke({
    headers: { authorization: "Bearer access-token" },
  });
  request.run();
  assert.equal(request.nextCalls, 1);
});

test("does not apply CSRF checks to safe methods", () => {
  const request = invoke({
    method: "GET",
    cookies: { keplex_access_token: "opaque-cookie" },
  });
  request.run();
  assert.equal(request.nextCalls, 1);
});
