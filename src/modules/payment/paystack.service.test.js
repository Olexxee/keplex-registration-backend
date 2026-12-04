import assert from "node:assert/strict";
import test from "node:test";
import { fetchPaystackRefundByReference } from "./paystack.service.js";

test("fetches a refund by its provider reference and selects the exact match", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  let requestedUrl;
  let requestedAuthorization;

  process.env.PAYSTACK_SECRET_KEY = "sk_test_refund_lookup";
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestedAuthorization = options.headers.Authorization;
    return {
      ok: true,
      json: async () => ({
        status: true,
        data: [
          { id: 1, reference: "other-refund", status: "processed" },
          { id: 2, reference: "refund/with spaces", status: "processing" },
        ],
      }),
    };
  };

  try {
    const result = await fetchPaystackRefundByReference("refund/with spaces");
    assert.equal(result.id, 2);
    assert.equal(result.status, "processing");
    assert.match(requestedUrl, /\/refund\?reference=refund%2Fwith%20spaces$/);
    assert.equal(requestedAuthorization, "Bearer sk_test_refund_lookup");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = originalSecret;
  }
});

test("returns null when Paystack has no refund with the requested reference", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYSTACK_SECRET_KEY = "sk_test_refund_lookup";
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ status: true, data: [] }),
  });

  try {
    assert.equal(await fetchPaystackRefundByReference("missing-refund"), null);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = originalSecret;
  }
});
