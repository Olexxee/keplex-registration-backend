import assert from "node:assert/strict";
import test from "node:test";
import { getPaystackWebhookPayment } from "./payment.webhook.js";

test("charge.success resolves the original transaction reference", () => {
  assert.deepEqual(
    getPaystackWebhookPayment({
      event: "charge.success",
      data: { reference: "KPX-TRN-123" },
    }),
    { type: "PAYMENT", reference: "KPX-TRN-123" },
  );
});

test("refund.processed resolves the original reference and minor-unit amount", () => {
  assert.deepEqual(
    getPaystackWebhookPayment({
      event: "refund.processed",
      data: {
        transaction_reference: "KPX-TRN-456",
        amount: "150000",
      },
    }),
    { type: "REFUND", reference: "KPX-TRN-456", amount: 150000 },
  );
});

test("refund events without a valid amount or original reference are ignored", () => {
  for (const data of [
    { transaction_reference: "KPX-TRN-789" },
    { transaction_reference: "KPX-TRN-789", amount: "0" },
    { transaction_reference: "KPX-TRN-789", amount: "1.5" },
    { transaction_reference: 123, amount: "10000" },
  ]) {
    assert.equal(
      getPaystackWebhookPayment({ event: "refund.processed", data }),
      null,
    );
  }
});

test("non-final refund events do not trigger payment reconciliation", () => {
  for (const event of [
    "refund.pending",
    "refund.processing",
    "refund.needs-attention",
    "refund.failed",
  ]) {
    assert.equal(
      getPaystackWebhookPayment({
        event,
        data: { transaction_reference: "KPX-TRN-789", amount: "10000" },
      }),
      null,
    );
  }
});

test("unrelated and malformed payment events are ignored", () => {
  assert.equal(
    getPaystackWebhookPayment({
      event: "charge.success",
      data: { reference: 42 },
    }),
    null,
  );
  assert.equal(
    getPaystackWebhookPayment({
      event: "transfer.reversed",
      data: { reference: "KPX-TRN-999" },
    }),
    null,
  );
  assert.equal(getPaystackWebhookPayment(null), null);
});
