# Paystack payment webhook reconciliation

The payment webhook accepts signed Paystack events and never treats the event
payload as authoritative financial state.

## Supported payment events

- `charge.success`: extract `data.reference`.
- `refund.processed`: extract `data.transaction_reference`, which identifies
  the original transaction being refunded.

Both event types trigger the existing server-to-server transaction verification
flow. The payment service validates the original reference, amount, and currency
before applying a transactional state transition. A refund event is not treated
as a completed reversal until Paystack's transaction verification reports the
original transaction as reversed.

Intermediate or unsuccessful refund events (`refund.pending`,
`refund.processing`, `refund.needs-attention`, and `refund.failed`) do not
reverse a payment. A failed refund leaves the original transaction successful.

## Signature verification

The endpoint verifies the HMAC-SHA512 signature against the exact raw request
body. It accepts the current `Paystack-Signature` header and retains
`X-Paystack-Signature` as a compatibility fallback. The webhook secret remains
server-side.

## Idempotency and delivery

Paystack may redeliver webhook events. Every supported event is reconciled
through `verifyPayment`, which uses the same transactional settlement path as
the customer return flow. Repeated successful events are safe to process.
Do not add provisioning or email side effects directly to the webhook handler.

## Operational verification

After deployment, confirm in the Paystack Dashboard that the endpoint receives
both transaction-success and processed-refund events, and that the endpoint
returns a 2xx response. Use test mode before enabling live refund notifications.
