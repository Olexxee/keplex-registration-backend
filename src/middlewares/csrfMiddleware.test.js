import assert from "node:assert/strict";
import test from "node:test";
import { createCsrfProtection } from "./csrfMiddleware.js";

const allowedOrigins = new Set(["https://kpxacademy.com.ng"]);
const middleware = createCsrfProtection(allowedOrigins);

const invoke = (req) => {
  let nextCalled = false;
  const result = middleware(
    {
      method: "POST",
      headers: {},
      cookies: {},
      get(name) { return this.headers[name.toLowerCase()]; },
      ...req,
    },
    {},
    () => { nextCalled = true; },
  );
  return { nextCalled, result };
};

test("allows cookie-authenticated state changes from the configured frontend origin", () => {
  const { nextCalled } = invoke({
    headers: { origin: "https://kpxacademy.com.ng" },
    cookies: { keplex_access_token: "cookie-token" },
  });
  assert.equal(nextCalled, true);
});

test("rejects cookie-authenticated state changes without an Origin", () => {
  assert.throws(
    () => invoke({ cookies: { keplex_refresh_token: "cookie-token" } }),
    /Origin is required/,
  );
});

test("rejects cookie-authenticated state changes from an untrusted Origin", () => {
  assert.throws(
    () => invoke({
      headers: { origin: "https://attacker.example" },
      cookies: { keplex_access_token: "cookie-token" },
    }),
    /Origin is required/,
  );
});

test("does not apply CSRF Origin checks to bearer-authenticated writes", () => {
  const { nextCalled } = invoke({
    headers: { authorization: "Bearer explicit-token" },
    cookies: { keplex_access_token: "ambient-cookie" },
  });
  assert.equal(nextCalled, true);
});

test("does not apply CSRF Origin checks to safe methods", () => {
  let nextCalled = false;
  middleware(
    { method: "GET", headers: {}, cookies: {} },
    {},
    () => { nextCalled = true; },
  );
  assert.equal(nextCalled, true);
});

test("does not block unauthenticated public writes", () => {
  const { nextCalled } = invoke({ headers: {}, cookies: {} });
  assert.equal(nextCalled, true);
});
