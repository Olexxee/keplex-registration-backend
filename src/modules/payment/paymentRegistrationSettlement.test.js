import assert from "node:assert/strict";
import test from "node:test";
import { getRegistrationSettlementAction } from "./paymentRegistrationSettlement.js";

test("verified success enrols an open registration", () => {
  assert.equal(getRegistrationSettlementAction({
    registrationStatus: "PENDING",
    paymentStatus: "SUCCESS",
  }), "MARK_PAID");
});

test("verified success on a cancelled registration is recorded for review", () => {
  assert.equal(getRegistrationSettlementAction({
    registrationStatus: "CANCELLED",
    paymentStatus: "SUCCESS",
  }), "REVIEW");
});

test("verified success on an expired registration is recorded for review", () => {
  assert.equal(getRegistrationSettlementAction({
    registrationStatus: "EXPIRED",
    paymentStatus: "SUCCESS",
  }), "REVIEW");
});

test("reversal does not reopen a cancelled or expired registration", () => {
  for (const registrationStatus of ["CANCELLED", "EXPIRED"]) {
    assert.equal(getRegistrationSettlementAction({
      registrationStatus,
      paymentStatus: "REVERSED",
    }), "REVIEW");
  }
});

test("reversal moves an open or paid registration to pending", () => {
  for (const registrationStatus of ["PENDING", "PAID"]) {
    assert.equal(getRegistrationSettlementAction({
      registrationStatus,
      paymentStatus: "REVERSED",
    }), "MARK_PENDING");
  }
});

test("non-settlement provider states do not change registration state", () => {
  assert.equal(getRegistrationSettlementAction({
    registrationStatus: "PENDING",
    paymentStatus: "FAILED",
  }), "NO_REGISTRATION_CHANGE");
});
