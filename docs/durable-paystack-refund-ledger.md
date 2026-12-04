# Durable Paystack refund ledger

## Scope

This subsystem records Paystack refunds independently from payments, reconciles cumulative processed amounts, and routes downstream operational decisions to the refund-review workflow. It does not initiate refunds.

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

## Payment and downstream reconciliation

- Parent payment states distinguish `PARTIALLY_REFUNDED` and `REFUNDED` from `REVERSED`. A Paystack transaction reversal can be the provider's representation of a processed refund; it must not be interpreted as proof that a workshop or souvenir should be reopened.
- Only cumulative `PROCESSED` refund resources contribute to the parent payment state. Pending, processing, needs-attention and failed refunds do not.
- The parent payment row is locked while refund totals and payment state are updated, preventing concurrent partial refunds from exceeding the original charge.
- A processed partial refund marks the parent `PARTIALLY_REFUNDED`; the cumulative total equalling the original amount marks it `REFUNDED`.
- Refund reconciliation does not mutate Registration, WorkshopBooking, SouvenirOrder, production, fulfilment, or customer access state.
- Each newly processed refund opens an auditable review case. The case carries the payment/refund references, amount totals and downstream entity state so an operator can decide what operational action is appropriate.
- A later transaction verification cannot overwrite `PARTIALLY_REFUNDED` or `REFUNDED` with `SUCCESS` or run the ordinary reversal side effects.
- A transaction-level `reversed` result without a processed refund ledger marks the payment `REVERSED` and flags linked business entities for review. It does not automatically move a paid registration to pending, a souvenir order to awaiting payment, or a confirmed workshop booking back to accepted. A transaction status alone is not an operational cancellation instruction.
- Workshop payment initialization is blocked after a successful, partially refunded or fully refunded attempt. Training registration already blocks checkout once the registration is `PAID`; paid souvenir orders are not eligible for another checkout.

## Operational boundaries

- The admin review case is a decision workflow, not a refund initiation or fulfilment mutation interface.
- Closing a review case records the decision only. It does not alter payment, registration, workshop, souvenir, production or fulfilment records.
- If a prior transaction verification already moved downstream state before a refund webhook arrived, the case must be reviewed against the recorded timeline. The refund subsystem will not attempt to reconstruct or reverse operational work automatically.
