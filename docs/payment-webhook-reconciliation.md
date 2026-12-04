# Paystack payment webhook reconciliation

The payment webhook accepts signed Paystack events and does not treat event
payload status as authoritative financial state.

## Supported events

- `charge.success`: extracts `data.reference` and invokes server-side
  transaction verification.
- `refund.processed`: extracts `data.transaction_reference` and the refund
  amount in minor currency units, then invokes refund reconciliation.

The payment service compares the refund amount with the recorded payment amount.
Only an exact full refund is eligible for the existing full-reversal settlement
path. Partial refunds are not represented by the current Payment schema and are
left unchanged for manual reconciliation. This prevents a partial refund from
incorrectly cancelling an entire registration, workshop booking, or souvenir
order.

Intermediate or unsuccessful refund events (`refund.pending`,
`refund.processing`, `refund.needs-attention`, and `refund.failed`) do not
reverse a payment.

## Signature verification

The endpoint verifies HMAC-SHA512 against the exact raw request body. It accepts
`Paystack-Signature` and retains `X-Paystack-Signature` as a compatibility
fallback. The webhook secret remains server-side.

## Idempotency and delivery

Paystack may redeliver webhook events. Supported events are reconciled through
the existing server-side verification and transactional settlement flow.
Repeated successful events do not directly repeat provisioning or email side
effects in the webhook handler.

## Operational verification

After deployment, use Paystack test mode to verify successful transaction and
processed-refund notifications. Confirm delivery and response status in the
Paystack Dashboard before relying on live refund notifications.
