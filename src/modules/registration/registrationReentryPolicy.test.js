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

test("current active registration's own pending payment is left to checkout recovery", () => {
  const blocker = getRegistrationPaymentBlocker([
    { id: "current", status: "PENDING", payments: [{ reference: "current-ref", status: "PENDING" }] },
    { id: "closed", status: "CANCELLED", payments: [{ reference: "old-ref", status: "PENDING" }] },
  ], "current");
  assert.equal(blocker.reference, "old-ref");
});

test("fully refunded attempts permit re-entry only after every downstream review case is closed", () => {
  const registration = {
    id: "closed",
    status: "CANCELLED",
    payments: [{
      reference: "KPX-TRN-REFUNDED",
      status: "REFUNDED",
      refundReviewCases: [{ status: "RESOLVED" }, { status: "DISMISSED" }],
    }],
  };
  assert.equal(getRegistrationPaymentBlocker([registration]), null);

  registration.payments[0].refundReviewCases[1].status = "IN_REVIEW";
  assert.equal(getRegistrationPaymentBlocker([registration]).status, "REFUNDED");
});

test("a refunded payment without a durable downstream review case remains blocked", () => {
  const blocker = getRegistrationPaymentBlocker([{
    id: "closed",
    status: "CANCELLED",
    payments: [{ reference: "KPX-TRN-REFUNDED", status: "REFUNDED", refundReviewCases: [] }],
  }]);
  assert.equal(blocker.status, "REFUNDED");
});
