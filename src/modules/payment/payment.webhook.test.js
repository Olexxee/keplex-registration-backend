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

test("all documented refund lifecycle events are recognized", () => {
  const events = [
    ["refund.pending", "pending"],
    ["refund.processing", "processing"],
    ["refund.needs-attention", "needs-attention"],
    ["refund.failed", "failed"],
    ["refund.processed", "processed"],
  ];

  for (const [eventType] of events) {
    assert.deepEqual(
      getPaystackWebhookPayment({
        event: eventType,
        data: {
          transaction_reference: "KPX-TRN-456",
          refund_reference: "refund-456",
        },
      }),
      {
        type: "REFUND",
        eventType,
        reference: "KPX-TRN-456",
        refundReference: "refund-456",
      },
    );
  }
});

test("refund events without a transaction reference remain processable for review", () => {
  for (const eventType of [
    "refund.pending",
    "refund.processing",
    "refund.needs-attention",
    "refund.failed",
    "refund.processed",
  ]) {
    assert.deepEqual(
      getPaystackWebhookPayment({ event: eventType, data: { refund_reference: "refund-1" } }),
      {
        type: "REFUND",
        eventType,
        reference: null,
        refundReference: "refund-1",
      },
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
