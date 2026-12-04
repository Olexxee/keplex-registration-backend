# Durable Paystack refund ledger

## Scope

This phase introduces persistence primitives for Paystack refund lifecycle reconciliation. It does not initiate refunds, mutate existing payment rows, or expose an admin refund workflow.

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

- Add Paystack refund fetch/list client methods.
- Ingest all refund lifecycle webhook events, persist before acknowledging, and reconcile each refund against Paystack's refund resource.
- Add aggregate/refund-limit invariants under a database transaction.
- Add durable manual-review cases for missing identities, mismatches, over-refunds, and ambiguous provider outcomes.
- Add admin search/detail/review endpoints and UI in a separate phase.
