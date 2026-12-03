# Privacy Governance — Phase 02

## Objective

Define a backward-compatible governance data model for KPX Academy's registration backend before implementing migrations or changing registration behaviour.

This phase covers:

- versioned legal documents;
- student age assessment and guardian authorization;
- purpose-specific consent evidence;
- privacy/data-subject requests;
- retention policy and deletion execution records;
- administrative audit events.

## Scope and safety

This is a **design proposal only**. It does not add Prisma models, create migrations, alter existing records, access production data, or change the public API.

The proposal is based on a source-code review of the current Prisma schema and README. Production database state, live environment variables, vendor contracts, actual Cloudinary access settings, and real retention practices have not been verified.

## Current architecture constraints

- The backend uses Prisma with PostgreSQL.
- Registration is currently a guest-style registration flow: `Registration` stores name, email, programme and status. There is no student account model in the inspected schema.
- `Payment` is associated with a registration, souvenir order, or workshop booking.
- `EmailOutbox` stores JSON payloads and has a scalar `registrationId` field but no declared Prisma relation to `Registration`.
- Workshop booking history is a domain-specific history model; it is not a general administrative audit log.
- Testimonials have publication status but no associated publication-consent record.
- Certificate submissions store student identity and proof-file metadata.
- The current `Registration` model has a unique constraint on `[trainingProgramId, email]`; the governance implementation must not casually change this behaviour.

## Proposed implementation sequence

1. **02A — Governance schema and migration:** add versioned legal documents, age assessment, guardian authorization, consent events, privacy requests, retention policies/executions and admin audit events.
2. **02B — Guardian authorization service:** add age-band routing and guardian verification without collecting identity documents by default.
3. **02C — Legal acceptance integration:** require the appropriate legal-document acknowledgements before registration/payment proceeds; store the exact document versions.
4. **02D — Privacy operations:** implement authenticated request intake, administrative workflow, retention execution and auditable deletion/anonymization.
5. **02E — Publication and IP controls:** connect testimonial/media publication to explicit consent and create a separate content ownership/licensing register.

Each implementation phase must include service, validator, controller, route and test changes as appropriate, with business logic in services and database transactions owned by the data layer/service transaction boundary. Keep controllers thin.

## Non-negotiable design rules

- Do not create student accounts merely to capture consent.
- Do not store raw verification codes, passwords, access tokens or identity-document images in governance records.
- Do not treat acceptance of a privacy notice as consent to unrelated optional processing.
- Keep marketing and testimonial/media publication consent separate from service/registration terms.
- Published legal-document versions are immutable. Correcting text creates a new version.
- Consent history is append-only: withdrawal creates a new event; it does not rewrite the original grant.
- Guardian verification and guardian consent are distinct facts and must be recorded distinctly.
- Do not hard-delete financial records merely to fulfil a privacy request. Determine whether to erase, anonymize, restrict or retain each record under an approved retention/legal basis.
- Preserve existing registration, payment, workshop, certificate and outbox behaviour until compatibility tests prove the change safe.
- No production migration until the schema diff, generated SQL, rollback/recovery plan and backup status have been reviewed.

## Required validation before implementation

- Confirm the legal entity/controller name and contact details.
- Obtain legal review of the age threshold, guardian consent requirements and any applicable statutory exception.
- Confirm the exact lawful basis and retention period for each processing purpose.
- Inspect the actual Paystack response fields persisted in `Payment.providerPayload`.
- Inspect every email-outbox payload type and failure/dead-letter behaviour.
- Verify Cloudinary access mode, delivery URLs, signed URL expiry and deletion capabilities.
- Identify Resend, Paystack, Render, PostgreSQL hosting and Cloudinary processing locations and contractual terms.
- Confirm the current registration frontend and API payload contract before changing validation.

## Deliverables

- `schema-proposal.md` — model design, relationships, migration sequencing and unresolved decisions.
- Approved Prisma schema diff and migration (not part of this documentation-only phase).
- Tests covering minor/adult paths, guardian verification, consent immutability, withdrawal, document versioning, privacy requests, retention and existing payment/registration compatibility.

## Completion criteria

Phase 02 is complete only when the schema proposal is reviewed, the unresolved legal/product decisions are settled, the migration is tested against a disposable database, and all existing tests plus new governance tests pass. Documentation approval alone does not mean the system is compliant or production-ready.
