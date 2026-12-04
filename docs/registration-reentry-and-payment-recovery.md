# Registration re-entry and payment recovery

## Registration identity

A training registration is an enrolment attempt, not a seat reservation. Training is delivered through the programme's Telegram access workflow; the system does not reserve physical capacity or enforce the legacy `TrainingProgram.capacity` field.

For one normalized email and programme:
- At most one active registration may exist. Active states are `PENDING` and `PAID`.
- A new attempt may be created after an earlier registration reaches `CANCELLED` or the legacy `EXPIRED` state.
- Closed registration rows, age assessments, guardian evidence, consent events, payments and audit history are retained. A new attempt receives a new registration ID and fresh registration-scoped guardian/consent records.
- The database partial unique index `Registration_active_program_email_key` enforces active uniqueness. An advisory transaction lock serializes concurrent creation for the same programme/email identity.

## Payment safety before re-entry

A closed registration does not cancel a Paystack authorization or prove the transaction failed. Before creating a new registration, the service inspects payment attempts linked to all historical registrations for the same programme/email.

These historical payment states block re-entry:
- `PENDING`: unresolved provider outcome; do not create another checkout.
- `SUCCESS`: previously paid; administrative review is required.
- `REVERSED`, `PARTIALLY_REFUNDED`, `REFUNDED`: financial reconciliation and downstream review are required.

The blocking response includes the existing payment reference so the student can contact the Academy. A fully refunded attempt becomes eligible for re-entry only after every linked durable downstream review case is resolved or dismissed; a refund alone does not authorize a new checkout. A payment may be verified through the existing public reference-verification endpoint, but an unresolved attempt must not be treated as failed based only on elapsed time or a closed registration.

Historical `FAILED` and `ABANDONED` attempts do not block a new attempt. The old registration and payment rows remain intact; the new checkout receives a new registration ID and a new Paystack reference.

## Concurrency and integrity

The application obtains a PostgreSQL transaction-scoped advisory lock using the programme ID and normalized email before it reads registration history or creates an active registration. The partial unique index remains the final database invariant if any caller bypasses the service.

The lock is not a capacity lock. No registration count is compared with programme capacity, and no pending registration consumes a seat.

## Migration

Apply `20261204110000_registration_reentry_after_cancellation` with:

```bash
npx prisma migrate deploy
npx prisma generate
```

The migration replaces the full programme/email unique index with a partial unique index covering only `PENDING` and `PAID`. It does not delete or rewrite registration, payment, guardian, consent, or audit records. Confirm there are no duplicate active programme/email pairs before applying it; migration failure must be investigated rather than bypassed.

## Explicit non-goals

- No automatic registration expiry.
- No seat reservation or capacity enforcement.
- No reopening or mutation of a historical cancelled registration.
- No automatic refund, cancellation of Paystack authorizations, or downstream fulfilment mutation.
- No new payment attempt while a prior provider attempt is unresolved or financially settled.
