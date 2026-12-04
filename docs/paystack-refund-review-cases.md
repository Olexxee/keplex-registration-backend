# Paystack refund review case operations

## Purpose

Refund webhook exceptions must be visible to an operator and must not be silently treated as successful reconciliation. The refund review case workflow records unresolved provider/payment mismatches and provides an authenticated admin queue.

## Case creation

The webhook processor opens an idempotent case linked to the source `PaystackWebhookEvent` for:
- Missing original transaction reference
- No matching local payment
- Missing Paystack refund reference
- Provider lookup/reconciliation failures
- Provider refund identity, transaction, amount, currency, or terminal-state mismatches
- Cumulative processed refunds exceeding the original payment

A source webhook event can open at most one review case. Case creation is idempotent by `sourceWebhookEventId`. The case event `CASE_OPENED` is also deduplicated.

The case stores normalized diagnostic facts only. Do not store raw webhook bodies, customer objects, access tokens, or payment credentials.

## Admin API

All routes require an authenticated `ADMIN` or `SUPER_ADMIN` session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/refund-review-cases/admin` | List cases with filters and pagination |
| GET | `/api/refund-review-cases/admin/:id` | Read case, related payment/refund/event and timeline |
| PATCH | `/api/refund-review-cases/admin/:id` | Assign, transition, or resolve/dismiss a case |

List filters:
- `status`: `OPEN`, `IN_REVIEW`, `RESOLVED`, `DISMISSED`
- `reasonCode`
- `paymentId`
- `assignedAdminId`
- `page` (default 1)
- `limit` (default 25, maximum 100)

Updates require a non-empty `reason`. Moving a case to `IN_REVIEW` requires an active admin assignee. Resolving or dismissing requires a resolution note.

## State machine

- `OPEN` → `IN_REVIEW` or `DISMISSED`
- `IN_REVIEW` → `OPEN`, `RESOLVED`, or `DISMISSED`
- `RESOLVED` and `DISMISSED` are terminal

Every admin update appends a `RefundReviewCaseEvent` and a general `AdminAuditEvent` in the same database transaction. Case events are protected by database triggers against update and delete. Case updates lock the case row to serialize concurrent decisions.

## Operator controls and non-goals

- A review case is not a refund instruction. Admin endpoints do not initiate, retry, cancel, or alter a Paystack refund.
- A case resolution does not mutate the parent `Payment`, registration, workshop booking, or souvenir order.
- Do not mark a case resolved solely because a webhook was received. Confirm the Paystack refund resource and related financial records first.
- Partial refunds do not mark a parent payment `REVERSED`.
- Full-refund parent/domain reconciliation remains a separate implementation phase.
- No production refund or payment test should be initiated to exercise this workflow; use the PostgreSQL integration suite.
