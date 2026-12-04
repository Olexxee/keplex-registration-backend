import assert from "node:assert/strict";
import test from "node:test";
import { getPaystackTransactionReference } from "./payment.webhook.js";

test("charge.success resolves the original transaction reference", () => {
  assert.equal(
    getPaystackTransactionReference({
      event: "charge.success",
      data: { reference: "KPX-TRN-123" },
    }),
    "KPX-TRN-123",
  );
});

test("refund.processed resolves its original transaction reference", () => {
  assert.equal(
    getPaystackTransactionReference({
      event: "refund.processed",
      data: { transaction_reference: "KPX-TRN-456" },
    }),
    "KPX-TRN-456",
  );
});

test("refund events that are not processed do not reverse a payment", () => {
  for (const event of [
    "refund.pending",
    "refund.processing",
    "refund.needs-attention",
    "refund.failed",
  ]) {
    assert.equal(
      getPaystackTransactionReference({
        event,
        data: { transaction_reference: "KPX-TRN-789" },
      }),
      null,
    );
  }
});

test("malformed or unrelated webhook events are ignored", () => {
  assert.equal(
    getPaystackTransactionReference({
      event: "charge.success",
      data: { reference: 42 },
    }),
    null,
  );
  assert.equal(
    getPaystackTransactionReference({
      event: "transfer.reversed",
      data: { reference: "KPX-TRN-999" },
    }),
    null,
  );
  assert.equal(getPaystackTransactionReference(null), null);
});
