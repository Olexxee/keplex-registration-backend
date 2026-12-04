# Paystack webhook operations

## Admin endpoint

`GET /api/payments/admin/webhook-operations`

Requires an authenticated `ADMIN` or `SUPER_ADMIN` session.

The endpoint is read-only. It returns:
- Total, processed, and unprocessed webhook receipt counts.
- Counts grouped by Paystack event type and processing state.
- Up to the 50 most recently received events.
- Safe payment/refund linkage and refund review-case status where available.
- A boolean attention indicator for events with a stored processing error.

It never returns the signed request body, payload hash, raw processing error, provider secrets, authorization URLs, or customer PII.

## Operational interpretation

- An unprocessed charge event indicates reconciliation did not complete. Check Render logs using the request ID and reconcile the transaction against Paystack before any manual action.
- An event with `reconciliationAttentionRequired` needs operator review; the endpoint deliberately does not expose raw error text.
- A refund event may be linked to a durable refund review case. Resolve the case through the refund-review workflow, not by editing payment or fulfilment records directly.
- Duplicate deliveries are deduplicated by the exact signed payload hash. A duplicate already marked processed is not reconciled again.
- Zero receipts do not prove webhook failure. Compare the period with actual Paystack payment/refund activity and provider delivery logs.

## Monitoring procedure

1. Review total and recent event counts after a real, authorized payment occurs.
2. Confirm a `charge.success` receipt is marked processed and the linked payment reflects server-side verification.
3. Review unprocessed receipts and attention flags at least once each business day during active payment operations.
4. Compare missing expected events with Paystack's webhook delivery history and Render request logs.
5. Never create test-mode or production charges solely to populate this dashboard without explicit approval.

This endpoint does not retry events, initiate refunds, alter payment status, or change registration, workshop, or souvenir fulfilment.
