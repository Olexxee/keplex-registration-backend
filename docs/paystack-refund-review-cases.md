# Paystack refund review case operations

## Purpose

Refund webhook exceptions and processed refunds requiring downstream decisions must be visible to an operator. The review-case workflow records unresolved provider/payment mismatches and downstream operational decisions. It does not initiate refunds or automatically change enrolment, workshop, souvenir, production, fulfilment, or customer-access state.

## Case creation

The webhook processor opens an idempotent case linked to the source `PaystackWebhookEvent` for:
- Missing original transaction reference
- No matching local payment
- Missing Paystack refund reference
- Provider lookup/reconciliation failures
- Provider refund identity, transaction, amount, currency, or terminal-state mismatches
- Cumulative processed refunds exceeding the original payment

The settlement workflow also opens a downstream review case for each newly processed refund:
- `PARTIAL_REFUND_DOWNSTREAM_REVIEW`
- `FULL_REFUND_DOWNSTREAM_REVIEW`

A source webhook event can open at most one exception review case. Case creation is idempotent by `sourceWebhookEventId`; the initial `CASE_OPENED` event is deduplicated as well. Downstream review cases are associated with the processed refund and its source webhook event.

The case stores normalized diagnostic facts only. Do not store raw webhook bodies, customer objects, access tokens, or payment credentials.

## Admin API

All routes require an authenticated `ADMIN` or `SUPER_ADMIN` session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/refund-review-cases/admin` | List cases with filters and pagination |
| GET | `/api/refund-review-cases/admin/assignees` | List active admin assignees (ID, name and role only) |\n| GET | `/api/refund-review-cases/admin/:id` | Read case, related payment/refund/event and timeline |
| PATCH | `/api/refund-review-cases/admin/:id` | Assign, transition, or resolve/dismiss a case |

List filters:
- `status`: `OPEN`, `IN_REVIEW`, `RESOLVED`, `DISMISSED`
- `reasonCode`
- `paymentId`
- `assignedAdminId`
- `page` (default 1)
- `limit` (default 25, maximum 100)

Updates require a non-empty `reason`. New assignments must target an active admin. A case remaining in `IN_REVIEW` must have an active assignee. Resolving or dismissing requires a resolution note.

## Admin workspace

The KPX Academy admin workspace is available at `/admin/refund-review-cases` and provides:
- Status, reason-code, and payment-ID filters
- Paginated case list and case detail
- Payment, refund, webhook and reconciliation-error evidence
- Case event timeline
- Assignment and guarded status/resolution controls

The workspace loads active assignees from the authenticated `/admin/assignees` endpoint and presents a selector. The endpoint returns only ID, name and role. If an existing assignee is later deactivated, the case detail preserves that historical assignee and marks the account inactive. An operator may resolve or dismiss the case without rewriting that assignment; the case must be reassigned to an active admin before it can remain in `IN_REVIEW`.

## State machine

- `OPEN` → `IN_REVIEW` or `DISMISSED`
- `IN_REVIEW` → `OPEN`, `RESOLVED`, or `DISMISSED`
- `RESOLVED` and `DISMISSED` are terminal

Every admin update appends a `RefundReviewCaseEvent` and a general `AdminAuditEvent` in the same database transaction. Case events are protected by database triggers against update and delete. Case updates lock the case row to serialize concurrent decisions.

## Financial and operational boundaries

- Paystack refund resources, not transaction verification responses, are authoritative for refund lifecycle status.
- Only `PROCESSED` refund resources contribute to the cumulative completed-refund total.
- A partial cumulative refund sets the parent payment to `PARTIALLY_REFUNDED`; a cumulative total equal to the original payment sets it to `REFUNDED`.
- A processed refund opens a downstream review case. It does not itself cancel a registration, reopen a checkout, cancel a workshop, change a souvenir order, stop production, or revoke customer access.
- A transaction-level `reversed` result without a processed refund resource marks the payment `REVERSED` and flags linked operational records for review; it does not automatically roll back fulfilment.
- A review case is not a refund instruction. Admin endpoints do not initiate, retry, cancel, or alter a Paystack refund.
- Case resolution records an administrative decision only. It does not mutate the parent `Payment`, registration, workshop booking, souvenir order, production, fulfilment, or customer access.
- Do not resolve a case from webhook receipt alone. Confirm the authoritative Paystack refund resource and reconcile the related financial records first.

## Validation and production safety

The PostgreSQL migration integration workflow runs `src/modules/payment/refundReviewCase.database.js` against an isolated database. It covers idempotent case creation, assignment, guarded resolution, append-only event history, and webhook exceptions.

Do not create production test payments or initiate provider refunds to exercise this workflow. Use the isolated PostgreSQL integration suite and synthetic records.
