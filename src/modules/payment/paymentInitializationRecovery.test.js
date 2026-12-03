import assert from "node:assert/strict";
import test from "node:test";
import {
  getInitializationRecoveryState,
  getInitializationUncertainMessage,
} from "./paymentInitializationRecovery.js";

test("pending payment with authorization URL can resume checkout", () => {
  assert.equal(getInitializationRecoveryState({
    status: "PENDING",
    authorizationUrl: "https://checkout.paystack.com/example",
  }), "CHECKOUT_AVAILABLE");
});

test("pending payment without authorization URL requires reconciliation", () => {
  assert.equal(getInitializationRecoveryState({
    status: "PENDING",
    authorizationUrl: null,
  }), "RECONCILIATION_REQUIRED");
});

test("non-pending payment does not block a new attempt by this recovery policy", () => {
  for (const status of ["FAILED", "ABANDONED", "REVERSED", "SUCCESS"]) {
    assert.equal(getInitializationRecoveryState({ status }), "NEW_ATTEMPT_ALLOWED");
  }
});

test("uncertain initialization message includes the provider reference and prevents another payment", () => {
  const message = getInitializationUncertainMessage("KPX-TRN-test-reference");
  assert.match(message, /KPX-TRN-test-reference/);
  assert.match(message, /Do not start another payment/);
  assert.match(message, /reconciled/);
});
