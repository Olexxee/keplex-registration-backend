# Phase 03 — Registration and guardian authorization audit

**Date:** 3 December 2026  
**Backend branch:** feat/guardian-registration-enforcement  
**Baseline:** Phase 02 governance branch, draft PR #42  
**Audit scope:** Source inspection of registration, payment, validation, database and notification paths. No production data or environment variables were accessed.

## Existing registration paths

### Checkout path

POST /api/payments/initialize currently accepts only student name, student email and training programme ID.

The payment service loads the programme, creates or reuses a pending registration, creates a pending Paystack payment, then initializes Paystack. It does not collect or verify age, guardian details, legal-document acceptance or guardian authorization.

### Direct registration path

POST /api/registrations is separately public and creates/reuses a pending registration. It does not initialize payment. It must nevertheless collect the same age declaration and guardian details, or be narrowed so it cannot create incomplete records that later reach checkout.

### Payment verification

The Paystack webhook verifies the transaction with Paystack before applying the payment. The registration is marked paid only after successful verification. Phase 03 must preserve this behavior and must not let a webhook bypass the guardian gate: only payments created after the gate may exist for a minor registration.

## Existing technical foundations

- Registration service owns registration lifecycle logic and uses Prisma transactions.
- Payment service owns Paystack checkout and verification.
- EmailOutbox worker already sends Resend-backed email and supports retry/dead-letter handling.
- Existing EmailOutboxType does not yet include guardian verification.
- Guardian challenge table already stores token/code hashes, expiry, attempts and consumption time.
- Guardian record currently allows multiple guardians per registration; the initial flow should use one designated guardian per registration unless a reviewed requirement says otherwise.
- ConsentEvent requires a versioned LegalDocument relation. A guardian authorization event cannot be recorded correctly until a published guardian-authorization document exists.
- The current frontend registration form has no age, guardian, privacy notice or terms fields.

## Risks and defects to address

1. Both public registration and payment initialization need a single authoritative age/guardian policy.
2. A minor must not receive a Paystack authorization URL or a payment record before guardian authorization is complete.
3. Repeated checkout submissions must reuse the same pending registration and must not create parallel pending payment records.
4. Challenge tokens and codes must be short-lived, one-time, attempt-limited and stored only as hashes.
5. Outbox payloads containing verification secrets must be erased after successful delivery and after terminal failure.
6. Verification must be transactionally serialized to prevent concurrent code attempts or replay.
7. Guardian email verification proves mailbox access only. The guardian must separately make an affirmative authorization declaration; the process does not independently establish legal identity or guardianship.
8. A published, versioned guardian-authorization document is a dependency for recording consent evidence. The backend must fail closed for under-18 checkout if that document is absent or retired.
9. The frontend must handle the intermediate guardian-verification state and must not assume every successful initialize response contains a Paystack URL.
10. Existing registration/payment status transitions, amount verification, webhook signature verification and onboarding email behavior must remain intact.

## Phase 03 implementation sequence

### 03A — Shared registration assessment
- Require an age-band declaration on every new registration.
- Record the declaration once per registration.
- Require guardian name, email and relationship for UNDER_13 and AGE_13_TO_17.
- Disallow guardian fields as a substitute for an adult's own age declaration.
- Use the same service policy from both public registration and payment initialization.

### 03B — Guardian verification
- Add an email-outbox message type and Resend template.
- Generate a high-entropy verification token and a short-lived one-time code.
- Persist only token/code hashes.
- Enforce expiry, attempt limit, one-time use and transactional concurrency protection.
- Erase secret-bearing outbox payloads after delivery or terminal failure.
- Record guardian authorization as a versioned ConsentEvent only after affirmative acceptance of the published guardian authorization document.

### 03C — Payment gate
- For under-18 registrations, return a guardian-verification-pending result instead of initializing Paystack.
- Permit checkout only after verified guardian status and a valid, non-withdrawn guardian authorization event.
- Reuse an existing pending payment authorization where safe; prevent concurrent duplicate pending checkouts.
- Keep adult checkout and existing Paystack verification semantics intact.

### 03D — Frontend integration
- Add age-band and conditional guardian fields.
- Show the actual published guardian authorization notice before guardian confirmation.
- Add verification-code entry and clear pending/success/error states.
- Resume checkout only after backend confirms authorization.
- Add privacy notice and student terms acknowledgement in the legal-document phase.

## Explicit limitations

- Email verification is not identity proof and does not independently prove parental/legal-guardian status.
- Legal text must be reviewed and approved before publication.
- No production migration or deployment is authorized by this audit.
- No historical records will be assigned fabricated age or consent evidence.
