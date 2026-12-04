import assert from "node:assert/strict";
import test from "node:test";
import { getPaymentRefundSettlementStatus } from "./paymentRefundSettlement.js";

test("no processed refunds preserve the ordinary payment lifecycle", () => {
  assert.equal(getPaymentRefundSettlementStatus({
    originalAmountMinor: 15000,
    processedRefundAmountMinor: 0,
  }), null);
});

test("a processed partial refund has its own payment state", () => {
  assert.equal(getPaymentRefundSettlementStatus({
    originalAmountMinor: 15000,
    processedRefundAmountMinor: 5000,
  }), "PARTIALLY_REFUNDED");
});

test("cumulative processed refunds equal to the original amount mark it refunded", () => {
  assert.equal(getPaymentRefundSettlementStatus({
    originalAmountMinor: 15000,
    processedRefundAmountMinor: 15000,
  }), "REFUNDED");
});

test("over-refunds are rejected instead of being classified as fully refunded", () => {
  assert.throws(() => getPaymentRefundSettlementStatus({
    originalAmountMinor: 15000,
    processedRefundAmountMinor: 15001,
  }), /cannot exceed/i);
});

test("invalid minor-unit totals are rejected", () => {
  assert.throws(() => getPaymentRefundSettlementStatus({
    originalAmountMinor: 0,
    processedRefundAmountMinor: 0,
  }), /positive safe integer/i);
  assert.throws(() => getPaymentRefundSettlementStatus({
    originalAmountMinor: 15000,
    processedRefundAmountMinor: -1,
  }), /non-negative safe integer/i);
});
