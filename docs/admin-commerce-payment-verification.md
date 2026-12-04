# Admin workshop and souvenir payment verification

## Purpose

Administrators need a way to reconcile an existing Paystack payment attempt from the workshop booking and souvenir order workspaces. The administrator does not mark an order or booking as paid manually.

## Endpoint

`POST /api/payments/admin/verify/:reference`

- Requires an authenticated `ADMIN` or `SUPER_ADMIN` session.
- Accepts only an existing Paystack payment linked to exactly one workshop booking or souvenir order.
- Rejects training-registration payments and unlinked payments.
- Uses the stored payment reference to query Paystack; the client cannot supply an amount, currency, booking ID, or order ID.
- Applies the existing payment settlement logic, including reference, amount, currency, idempotency, refund-ledger and downstream-state protections.

## Admin list data

The admin workshop-booking and souvenir-order list responses expose payment attempts with only:
- internal payment ID
- provider reference
- amount and currency
- payment status
- created and paid timestamps

Provider payloads, authorization URLs, access tokens, and other payment secrets are not exposed.

## State rules

- A workshop booking can move from `ACCEPTED` to `CONFIRMED` only through successful server-side payment settlement.
- A souvenir order moves to `PAID` only through successful server-side payment settlement.
- Production/fulfilment remains a separate administrative workflow.
- Refund and reversal states are never overwritten by a later transaction verification.
- Admins cannot manually set a souvenir order to `PAID` through the order-status endpoint.

## Verification boundary

The action reconciles an existing reference; it does not initialize a new charge, create a payment, initiate a refund, or mutate external Paystack state. Use existing records only. Do not create production test payments to exercise this workflow.
