import test from "node:test";
import assert from "node:assert/strict";
import { getRegistrationPaymentBlocker } from "./registrationReentryPolicy.js";

test("unresolved and financially settled historical attempts block re-entry", () => {
  for (const status of ["PENDING", "SUCCESS", "REVERSED", "PARTIALLY_REFUNDED", "REFUNDED"]) {
    const blocker = getRegistrationPaymentBlocker([{
      status: "CANCELLED",
      payments: [{ reference: `KPX-TRN-${status}`, status }],
    }]);
    assert.equal(blocker.status, status);
  }
});

test("failed and abandoned historical attempts permit a fresh registration", () => {
  const blocker = getRegistrationPaymentBlocker([{
    status: "CANCELLED",
    payments: [
      { reference: "KPX-TRN-FAILED", status: "FAILED" },
      { reference: "KPX-TRN-ABANDONED", status: "ABANDONED" },
    ],
  }]);
  assert.equal(blocker, null);
});

test("registration history is checked newest registration first", () => {
  const blocker = getRegistrationPaymentBlocker([
    { status: "CANCELLED", payments: [{ reference: "newer", status: "FAILED" }] },
    { status: "EXPIRED", payments: [{ reference: "older", status: "PENDING" }] },
  ]);
  assert.equal(blocker.reference, "older");
});
