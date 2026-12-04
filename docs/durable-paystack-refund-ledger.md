# Durable Paystack refund ledger

## Scope

This phase introduces the persistence and webhook-reconciliation foundation for Paystack refunds. It does not initiate refunds, mutate existing payment rows, or expose an admin refund workflow.

## Data model

- `PaymentRefund` stores each provider refund independently from its parent `Payment`. A payment can therefore have multiple partial refunds.
- Refund statuses mirror Paystack's lifecycle: `PENDING`, `PROCESSING`, `NEEDS_ATTENTION`, `FAILED`, and `PROCESSED`.
- Provider refund ID and refund reference are nullable because early webhook notifications may not contain a refund reference. When supplied, both are unique.
- `PaystackWebhookEvent` stores normalized webhook facts and a SHA-256 fingerprint of the exact signed body. The unique fingerprint prevents identical Paystack redeliveries from being ingested more than once.
- Provider snapshots must contain only normalized, non-PII fields. Do not persist full webhook bodies or customer objects.

## Reconciliation invariants

1. Never infer refund status from `GET /transaction/verify/:reference`.
2. Retrieve authoritative refund state using Paystack's refund resource endpoints.
3. A partial refund does not set the parent payment to `REVERSED`.
4. Only a provider-confirmed `processed` refund contributes to the completed-refund aggregate.
5. A failed refund does not reduce the completed-refund aggregate.
6. Multiple processed partial refunds must be aggregated against the original payment amount; over-refunds and currency mismatches require manual review.
7. Webhook receipt is not proof that a refund has completed.
8. Do not delete refund or webhook history as part of ordinary payment cleanup.

## Follow-on implementation

- Paystack refund lookup uses `GET /refund?reference=...`; transaction verification is not used as refund proof.
- Ingest `refund.pending`, `refund.processing`, `refund.needs-attention`, `refund.failed`, and `refund.processed` events.
- Persist the signed-body fingerprint before acknowledging; unprocessed events remain retryable.
- If an early event lacks `refund_reference`, persist it as a manual-reconciliation exception rather than inventing an identity.
- Reconcile amounts and currencies against the provider resource and enforce cumulative processed-refund limits in minor units.
- Lock the parent payment row inside the refund database transaction before reading/updating the aggregate, serializing concurrent refunds for the same payment and preventing race-condition over-refunds.
- Durable manual-review case management and admin search/detail/review endpoints remain a separate phase.
