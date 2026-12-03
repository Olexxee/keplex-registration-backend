import assert from "node:assert/strict";
import test from "node:test";
import { getRegistrationCancellationOutcome } from "./registrationLifecycle.js";

test("pending registration without an outstanding payment can be cancelled", () => {
  assert.deepEqual(
    getRegistrationCancellationOutcome({ registrationStatus: "PENDING" }),
    { action: "CANCEL", paymentReconciliationRequired: false },
  );
});

test("pending registration with an outstanding payment requires reconciliation", () => {
  assert.deepEqual(
    getRegistrationCancellationOutcome({
      registrationStatus: "PENDING",
      pendingPaymentCount: 2,
    }),
    { action: "CANCEL", paymentReconciliationRequired: true },
  );
});

test("cancelling an already cancelled registration is idempotent and preserves payment warning", () => {
  assert.deepEqual(
    getRegistrationCancellationOutcome({
      registrationStatus: "CANCELLED",
      pendingPaymentCount: 1,
    }),
    { action: "ALREADY_CANCELLED", paymentReconciliationRequired: true },
  );
});

test("paid registrations cannot be cancelled", () => {
  assert.equal(
    getRegistrationCancellationOutcome({ registrationStatus: "PAID" }).action,
    "REJECT_PAID",
  );
});

test("expired registrations cannot be silently reclassified as cancelled", () => {
  assert.equal(
    getRegistrationCancellationOutcome({ registrationStatus: "EXPIRED" }).action,
    "REJECT_CLOSED",
  );
});
