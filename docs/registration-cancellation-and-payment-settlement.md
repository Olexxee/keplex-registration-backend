# Registration cancellation and payment settlement

## State ownership

A registration and its payment are separate state machines. Cancelling a registration does not prove that Paystack cancelled or invalidated an authorization URL. A pending provider attempt must therefore remain pending until provider evidence establishes its outcome.

## Concurrency rule

The registration state transition is compare-and-set:

- Cancellation changes `PENDING` to `CANCELLED` only when the row is still `PENDING`.
- Verified payment settlement changes `PENDING` to `PAID` only when the row is still `PENDING`.
- If cancellation wins, a later verified Paystack success is committed as `Payment.SUCCESS`, the registration remains `CANCELLED`, and the verification response flags `registrationNeedsReview`.
- If settlement wins, cancellation cannot overwrite `PAID` and is rejected.
- A cancelled registration with an outstanding `PENDING` payment returns `paymentReconciliationRequired=true` and the unresolved payment count.

The payment update and its settlement side effects remain in one database transaction. A verified financial event is not rolled back merely because the enrolment is closed.

## Operational limits

This does not cancel a Paystack transaction or revoke an already-issued authorization URL. Paystack initialization has no general cancellation operation in this integration. Admins must reconcile pending references against Paystack before deciding whether to reopen enrolment, refund, or take any further payment action.

Do not mark an ambiguous attempt `FAILED` or `ABANDONED` merely because the registration was cancelled. A provider success may still arrive later.

## Expiry

This change does not introduce automatic expiry. `EXPIRED` remains a closed registration state; the cancellation endpoint does not silently convert it to `CANCELLED`. A separate expiry workflow must define the eligibility window, pending-payment reconciliation, race-safe transition, audit evidence, and recovery policy before it is enabled.

## Validation

Unit tests cover cancellation decision outcomes. CI must validate the compare-and-set integration and payment settlement behavior before merge. No production migration or data mutation is required for these application-level transitions.
