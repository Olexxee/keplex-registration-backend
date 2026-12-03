# Phase 03 — Backend implementation

**Status:** Backend implementation and CI validation passed; PR #43 remains draft and unmerged  
**Branch:** feat/guardian-registration-enforcement  
**Date:** 3 December 2026

## Delivered

- Both public registration creation and Paystack initialization use the shared registration preparation service.
- Every new registration requires an age-band declaration: UNDER_13, AGE_13_TO_17 or AGE_18_PLUS.
- The actor who declared the age band is recorded; no exact date of birth is collected.
- Under-18 registrations require one designated guardian with name, email and relationship.
- One guardian per registration is enforced by a unique database index.
- A current published GUARDIAN_AUTHORIZATION document is required before the under-18 flow can proceed.
- The backend creates a high-entropy verification token and six-digit code. Only the token hash and salted scrypt code hash are stored in the challenge row.
- Verification code delivery uses the existing Resend email outbox.
- Challenge expiry is ten minutes, the attempt limit is five, and successful verification consumes the challenge.
- Conditional database updates prevent replay and serialize concurrent attempts.
- The guardian must affirmatively accept the exact published authorization document. A version-linked ConsentEvent records the grant.
- Under-18 payment initialization returns a guardian-verification-pending response and creates no Payment row or Paystack authorization.
- Checkout may continue only after the guardian email is verified and the latest authorization event grants the current published document.
- Existing pending Paystack authorization is reused on subsequent checkout attempts.
- A PostgreSQL partial unique index enforces at most one PENDING registration payment per registration; the migration fails safely if legacy duplicates require reconciliation.
- One-time guardian codes are removed from outbox payloads after successful delivery or terminal failure.
- Frontend validation is not trusted; backend Zod validation and service checks are authoritative.

## API contracts

### POST /api/payments/initialize

Required body:
- name
- email
- trainingProgramId
- ageBand
- ageDeclaredBy (defaults to STUDENT if omitted)
- guardian { fullName, email, relationship } for under-18 age bands

For under-18 students without current authorization, the response includes:
- registrationId
- guardianVerificationRequired: true
- verificationToken
- expiresAt
- message

It does not include a Paystack URL or payment ID.

### GET /api/registrations/guardian-authorization-document

Returns the currently published and effective guardian authorization document. Returns 404 if no such document exists.

### POST /api/registrations/guardian-verification/verify

Requires:
- verificationToken
- six-digit code
- guardianAuthorizationDocumentId
- authorizationAccepted: true

On success it consumes the challenge, marks the guardian email as verified, and records the version-linked guardian authorization event.

## CI validation

The following passed in GitHub Actions on 3 December 2026:
- Prisma validation and client generation.
- All migrations applied to clean PostgreSQL 16; migration state confirmed.
- Governance database constraints and evidence immutability integration test.
- Guardian registration/payment gate integration test.
- Existing backend test suite.
- Registration validation unit tests are included in npm test.

## Limitations and remaining work

1. Email verification proves mailbox access only. It does not independently prove legal identity or legal guardianship.
2. No current guardian authorization document has been published as part of this PR. Under-18 checkout therefore fails closed until Phase 04 authors, reviews and publishes it.
3. Student privacy notice and student terms acceptance are Phase 04.
4. The partial unique index prevents simultaneous duplicate pending registration payments. The migration includes a preflight check and intentionally stops if pre-existing duplicate pending rows require manual reconciliation.
5. The current age-band declaration is self-reported. Any risk-based age/authority review process is still to be defined.
6. No production migration, database access or Render environment change has occurred.

## Next actions

- Complete review of backend PR #43 and frontend PR #77; both currently remain draft and unmerged.
- Complete Phase 04 legal-document drafting, admin publication controls and versioned student/guardian acceptance.
- Rehearse the new partial unique index migration against a disposable copy of the current database and resolve any legacy duplicate pending payments if found.
- Rehearse migration against a disposable copy of the current production schema before any deployment.
