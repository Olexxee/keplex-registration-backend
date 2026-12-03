import assert from "node:assert/strict";
import test from "node:test";
import {
  getInitializationRecoveryState,
  getInitializationUncertainMessage,
  isDefinitivePaystackInitializationRejection,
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

test("definitive provider 4xx rejections can safely release the local attempt", () => {
  for (const httpStatus of [400, 401, 403, 404, 422, 429]) {
    assert.equal(isDefinitivePaystackInitializationRejection({
      httpStatus,
      message: "Invalid request",
    }), true);
  }
});

test("network errors and provider 5xx responses remain ambiguous", () => {
  for (const httpStatus of [undefined, 0, 200, 500, 502, 503]) {
    assert.equal(isDefinitivePaystackInitializationRejection({
      httpStatus,
      message: "Request failed",
    }), false);
  }
});

test("duplicate-reference responses remain ambiguous because a provider transaction may exist", () => {
  assert.equal(isDefinitivePaystackInitializationRejection({
    httpStatus: 400,
    message: "Duplicate transaction reference",
  }), false);
});
