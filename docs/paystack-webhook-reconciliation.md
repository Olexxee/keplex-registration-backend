# Paystack webhook receipt and reconciliation

## Ingestion contract

The webhook endpoint verifies the HMAC-SHA512 signature against the exact raw request body before processing an event. It computes a SHA-256 hash of those exact bytes and uses the unique `PaystackWebhookEvent.payloadHash` as the delivery identity.

Receipt creation uses an atomic insert with conflict skipping followed by a read of the winning row. Concurrent deliveries of the same signed payload therefore converge on one durable receipt instead of failing on a unique-key race.

## Charge success

`charge.success` now follows this sequence:

1. Persist or retrieve the durable event receipt, including event type, transaction reference and any matching local payment ID.
2. If the receipt is already processed, acknowledge the duplicate without another provider verification.
3. Verify the transaction against Paystack using the original reference and the existing amount/currency/reference checks.
4. Apply the existing idempotent settlement rules.
5. Mark the receipt processed only after verification and settlement succeed.

A failed charge verification leaves `processedAt` unset and records a generic processing note. The webhook request fails so provider redelivery can retry. Admins can also use the existing per-reference verification workflow. A durable receipt does not itself prove payment success.

## Refund events

Refund events continue to be reconciled against Paystack's dedicated refund resource, not inferred from transaction verification. Only provider-confirmed `PROCESSED` refunds contribute to the cumulative refund total. Payment financial state and downstream review cases are updated in the existing transaction; enrolment, workshop fulfilment and souvenir fulfilment are not automatically reversed.

## Operational checks

Use the event ledger to inspect event types, age and processing state. A received event with a null `processedAt` requires investigation; it is not proof of a failed payment or refund.

Example read-only query:

```sql
SELECT
  "eventType",
  COUNT(*) AS "total",
  COUNT(*) FILTER (WHERE "processedAt" IS NULL) AS "unprocessed",
  MIN("receivedAt") AS "oldestReceivedAt"
FROM "PaystackWebhookEvent"
GROUP BY "eventType"
ORDER BY "eventType";
```

Do not manually set payment status, mark a webhook processed, or delete an event to clear an operational alert. Reconcile the referenced transaction/refund with Paystack first, then use the supported verification or review workflow. Do not expose raw webhook payloads, signatures, API credentials or customer data in logs.

## Validation

The PostgreSQL integration test `src/modules/payment/paymentWebhookEvent.database.js` simulates concurrent duplicate `charge.success` delivery and verifies one durable receipt, successful settlement, one onboarding email and no additional verification after the receipt is processed.
