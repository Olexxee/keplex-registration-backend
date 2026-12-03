# KPX Academy Governance Schema Proposal

**Repository:** `Olexxee/keplex-registration-backend`  
**Status:** Implemented in draft PR #42; validation and review pending  
**Basis:** Source inspection of `prisma/schema.prisma`, `package.json` and repository README  
**Data safety:** No production database was accessed or changed.

## 1. Executive decision

Add a governance domain that records legal-document versions, age assessment, guardian verification/authorization, purpose-specific consent events, privacy requests, retention operations and administrative audit events.

Do not add a student authentication/account model. The current product is registration-based and governance does not justify introducing passwords or student sessions.

Do not put every legal concern into `Registration` as booleans such as `acceptedTerms`, `isMinor` or `marketingConsent`. Those fields cannot reliably establish which document was accepted, by whom, for what purpose, or whether consent was later withdrawn.

## 2. Existing schema findings

### 2.1 Registration

Current `Registration` fields are `name`, `email`, `trainingProgramId`, `status`, timestamps and relations to payments, certificate submissions and certificates.

There is no declared date-of-birth/age field, guardian relation, consent relation or legal-document version reference. The model is uniquely constrained by `[trainingProgramId, email]`.

**Implication:** Add related governance records rather than changing the core registration identity model in the first migration.

### 2.2 Payment and communications

`Payment` stores `authorizationUrl`, `accessCode`, `providerPayload` and `onboardingSnapshot`. These fields may contain provider or student data and require field-level minimization and retention rules.

`EmailOutbox` stores a JSON `payload` and a scalar `registrationId`, but the inspected Prisma schema does not declare a relation from that field to `Registration`. A retention job cannot assume referential cleanup will cascade.

The `Payment.registration` relation currently uses `onDelete: Cascade`. Deleting a registration therefore risks deleting associated payment records. Do not implement erasure by deleting a Registration row until financial-record obligations and the desired anonymization strategy have been resolved.

### 2.3 Existing audit-like records

`WorkshopBookingHistory` records workshop-specific changes and optional admin actor. It is useful domain history, but it does not cover registration, payments, content publication, admin account changes, data exports or privacy operations.

### 2.4 Other personal-data surfaces

- `CertificateSubmission`: student name/email, proof URL, Cloudinary public ID, original filename, MIME type, byte size, notes and review notes.
- `Certificate`: student name/email, certificate metadata, document URL/public ID, issuer and revocation data.
- `Testimonial`: name, role, message, rating and image URL, with no consent relation.
- `SouvenirOrder` and `SouvenirEnquiry`: customer identity/contact details, notes and possible uploaded media.
- `WorkshopBooking`: customer identity/contact details, event/venue data, notes and guest access state.
- `EmailOutbox`: payload and last error can contain personal data or sensitive links.
- `TrainingProgram` and `Resource`: programme content and educational resources. These are content/IP assets, not student consent records.

## 3. Proposed logical model

The Prisma models and enum names below are now present in the implementation branch. The accompanying PostgreSQL migration adds database checks and triggers that Prisma's schema language does not express directly; migration parity and runtime behaviour remain subject to CI and review.

### 3.1 LegalDocument

Purpose: maintain a reproducible record of the exact policy/terms version shown to a person.

Suggested fields:

- `id` — CUID primary key.
- `documentType` — enum: PRIVACY_NOTICE, STUDENT_TERMS, WEBSITE_TERMS, REFUND_POLICY, COPYRIGHT_POLICY, COOKIE_NOTICE, MEDIA_RELEASE, MARKETING_NOTICE.
- `version` — immutable human-readable version, e.g. `1.0.0`.
- `title`, `content` — exact published text or immutable content snapshot.
- `contentHash` — SHA-256 of the canonical content.
- `status` — DRAFT, PUBLISHED, RETIRED.
- `effectiveAt`, `publishedAt`, `createdAt`.
- `createdByAdminId` — nullable actor reference, with actor snapshot in audit event.

Constraints: unique `[documentType, version]`; index `[documentType, status, effectiveAt]`.

**Immutability:** Once published, content, type and version must not be updated. A correction creates a new version. Retiring a version must not delete it or invalidate existing acceptance evidence.

### 3.2 RegistrationAgeAssessment

Purpose: record the age route used for a registration without collecting exact date of birth by default.

Suggested fields:

- `id`, `registrationId` (unique relation).
- `ageBand` — UNDER_13, AGE_13_TO_17, AGE_18_PLUS.
- `declaredBy` — STUDENT, PARENT_OR_GUARDIAN.
- `declaredAt`, `assessmentMethod`, `assessmentVersion`.
- `reviewStatus` — DECLARED, PENDING_VERIFICATION, VERIFIED, REJECTED, NEEDS_REVIEW.
- `reviewedAt`, `reviewedByAdminId` (nullable).

Avoid DOB collection unless legal review establishes it is necessary. Age-band declaration is a routing signal, not proof of age. If later verification is needed, store method, result, timestamp and minimal reference—not raw identity documents or raw verification codes.

### 3.3 RegistrationGuardian

Purpose: store guardian contact and relationship information for a specific minor registration.

Suggested fields:

- `id`, `registrationId`.
- `fullName`, `email`, `phone`.
- `relationship` — PARENT, LEGAL_GUARDIAN, OTHER_AUTHORIZED_CARER.
- `verificationStatus` — NOT_STARTED, PENDING, VERIFIED, FAILED, EXPIRED.
- `verificationMethod`, `verificationRequestedAt`, `verifiedAt`, `verificationExpiresAt`.
- `createdAt`, `updatedAt`.

Allow more than one guardian record per registration only if the workflow requires it. Do not create a global guardian identity directory in the first release; it adds cross-student linkage and unnecessary exposure.

Do not store OTPs, raw challenge tokens or identity-document images in this table. Verification challenges should use a separate short-lived table with hashed secrets, expiry, attempt count and consumed timestamp, following the existing guest-access challenge pattern.

### 3.4 ConsentEvent

Purpose: preserve a chronological, append-only record of consent and withdrawal.

Suggested fields:

- `id`, `registrationId`.
- `legalDocumentId` — nullable only for a purpose that is not represented by a document; prefer a document reference wherever applicable.
- `purpose` — SERVICE_TERMS, PRIVACY_ACKNOWLEDGEMENT, GUARDIAN_AUTHORIZATION, MARKETING_EMAIL, TESTIMONIAL_PUBLICATION, IMAGE_VIDEO_PUBLICATION.
- `eventType` — GRANTED, WITHDRAWN.
- `actorType` — STUDENT, GUARDIAN, ADMIN.
- `actorNameSnapshot`, `actorEmailSnapshot` — only where necessary to evidence who acted.
- `guardianId` — nullable relation where the guardian acted.
- `capturedAt`, `captureMethod`, `source` (e.g. registration web flow).
- `evidenceMetadata` — limited JSON metadata; no raw secrets or unnecessary device fingerprinting.
- `idempotencyKey` — unique per submitted event where the API supports it.

Indexes: `[registrationId, purpose, capturedAt]`, `[legalDocumentId]`, `[guardianId, capturedAt]`.

Do not update a GRANTED row to WITHDRAWN. Insert a new WITHDRAWN event. Current consent state is derived from the latest valid event for that registration and purpose. The service must prevent a student from granting guardian-only authorization and must ensure the referenced guardian has completed the required verification.

**Important distinction:** acknowledging receipt of a privacy notice is not the same as granting consent. Do not make consent the lawful basis for every processing activity.

### 3.5 PrivacyRequest

Purpose: manage data-subject requests with controlled access and a traceable outcome.

Suggested fields:

- `id`, `requestReference` (unique).
- `requestType` — ACCESS, CORRECTION, ERASURE, RESTRICTION, OBJECTION, PORTABILITY, CONSENT_WITHDRAWAL, COMPLAINT.
- `requesterType` — STUDENT, GUARDIAN, FORMER_STUDENT, OTHER.
- `registrationId` nullable; requests may arrive before a registration can be confidently matched.
- `requesterName`, `requesterEmail`; guardian authority evidence reference where applicable.
- `status` — RECEIVED, IDENTITY_CHECK, IN_REVIEW, AWAITING_INFORMATION, APPROVED, PARTIALLY_APPROVED, REJECTED, COMPLETED.
- `receivedAt`, `dueAt`, `resolvedAt`.
- `assignedAdminId`, `resolutionSummary`, `decisionReason`.
- `createdAt`, `updatedAt`.

Avoid placing copies of identity documents or entire exported datasets in this row. Store restricted evidence separately with access controls and expiry. Do not expose request records through public registration endpoints.

### 3.6 RetentionPolicy and RetentionExecution

Purpose: define and evidence scheduled retention actions without hard-coding deletion rules into unrelated modules.

`RetentionPolicy` suggested fields:

- `id`, `recordType`, `purpose`, `retentionPeriodDays` or explicit review date.
- `action` — DELETE, ANONYMIZE, RESTRICT, REVIEW.
- `trigger` — e.g. registration closed, payment settled, certificate revoked, last activity.
- `legalBasisNote`, `active`, `effectiveAt`, timestamps.

`RetentionExecution` suggested fields:

- `id`, `policyId`, `recordType`, `recordId`.
- `actionAttempted`, `outcome` — COMPLETED, SKIPPED_LEGAL_HOLD, FAILED, NEEDS_REVIEW.
- `reason`, `executedAt`, `actorType` (SYSTEM or ADMIN), `actorAdminId` nullable.
- `resultMetadata` — minimal non-sensitive operational evidence.

Do not put a generic cascade-delete mechanism behind these tables. Each record type needs an explicit handler that understands linked payment, certificate, email, uploaded-file and legal-hold dependencies.

### 3.7 AdminAuditEvent

Purpose: capture security- and privacy-relevant admin actions across modules.

Suggested fields:

- `id`, `actorAdminId` nullable, `actorNameSnapshot`, `actorRoleSnapshot`.
- `action`, `targetType`, `targetId`.
- `outcome` — SUCCESS, DENIED, FAILED.
- `reason`, `requestId`, `createdAt`.
- `metadata` — allowlisted, non-secret metadata only.

Examples: view/export of sensitive student records, guardian verification decision, consent override, policy publication, privacy-request decision, retention execution, certificate proof access, admin role/session changes.

Do not store passwords, tokens, raw request bodies, payment credentials or full personal-data exports in audit metadata. Prefer no cascading deletion from AdminUser; preserve actor snapshots if the admin account is later removed or disabled.

## 4. Relationship overview

```text
Registration
  ├── RegistrationAgeAssessment (1:1)
  ├── RegistrationGuardian (1:N)
  │     └── GuardianVerificationChallenge (1:N, short-lived)
  ├── ConsentEvent (1:N)
  │     ├── LegalDocument (N:1)
  │     └── RegistrationGuardian (optional actor relation)
  └── PrivacyRequest (0:N)

LegalDocument
  └── ConsentEvent (1:N)

RetentionPolicy
  └── RetentionExecution (1:N)

AdminUser
  └── AdminAuditEvent (1:N, nullable relation + actor snapshot)
```

This is a logical design, not finalized Prisma syntax. Foreign-key deletion behaviour, optionality and indexes must be reviewed against the actual service workflows before migration.

## 5. Important design decisions and trade-offs

### 5.1 Registration creation sequence

Recommended sequence:

1. Collect student name, email, programme and age band.
2. If 18+, capture required privacy acknowledgement and student terms acceptance.
3. If under 18, collect guardian contact and relationship; initiate guardian verification.
4. Capture guardian authorization only after successful verification and presentation of the relevant terms/privacy information.
5. Create or finalize the registration and persist all required governance events transactionally.
6. Only then permit payment initialization.

The precise order may require a pending registration/draft state so the guardian can complete verification before payment. Do not create a paid registration or initiate checkout before required authorization is complete.

### 5.2 Age bands

Use UNDER_13, AGE_13_TO_17 and AGE_18_PLUS as initial routing bands. Do not treat the declaration as proof. Whether the exact statutory threshold or a specific educational-service exception changes the guardian workflow requires Nigerian privacy counsel review before release.

### 5.3 Consent and terms

Mandatory service terms and privacy acknowledgements must be distinct from optional marketing and publication permissions. Optional boxes must be unchecked by default. Store the exact legal-document ID/version and event timestamp.

### 5.4 Guardian verification

Email challenge is a proportionate first option, but email possession alone does not conclusively prove legal guardianship. The risk assessment and legal review must decide whether an additional attestation or verification method is needed. Never silently equate a verified email address with verified legal authority.

### 5.5 Testimonials and media

A testimonial's PENDING/APPROVED status is moderation, not publication consent. Before publishing a name, image, role or testimonial, require an appropriate separate permission record. For minors, guardian authorization and age-appropriate student assent should be assessed by counsel.

### 5.6 Financial and certificate retention

Do not erase payment evidence merely because a student requests deletion. Define which fields must be retained for accounting, fraud prevention, disputes or legal obligations, and anonymize unrelated identity fields where legally permissible. Certificates and proof-of-work may have separate educational/contractual retention requirements.

## 6. Migration plan

### Migration 1 — additive governance core

Add new tables and enums only:

- LegalDocument
- RegistrationAgeAssessment
- RegistrationGuardian
- GuardianVerificationChallenge
- ConsentEvent
- PrivacyRequest
- RetentionPolicy
- RetentionExecution
- AdminAuditEvent

Add nullable relation fields to existing models only if the reviewed implementation requires them. Do not make existing registration fields mandatory in the first migration.

No backfill should invent historical consent or guardian approval. Existing registrations must remain marked as legacy/unverified until a lawful, documented remediation process is chosen.

### Migration 2 — registration enforcement

After the frontend/API contract is ready, update registration validation and services to enforce age and legal acceptance. Preserve the existing unique registration constraint and payment idempotency behaviour. Add tests for adult, minor, guardian verification failure, duplicate submissions and incomplete consent.

### Migration 3 — publication and privacy operations

Connect testimonials/media publication, privacy-request handling and retention handlers. Add storage-provider deletion and email-outbox cleanup only after vendor behaviour and dependencies have been verified.

### Rollback and recovery

- Generate migration SQL and inspect every DDL statement.
- Test apply and rollback/recovery on a disposable PostgreSQL database using a copy of the schema, not production data.
- Confirm additive migrations do not lock or rewrite large tables unexpectedly.
- Back up production before deployment.
- Never roll back by dropping governance evidence after it has been used to demonstrate consent. Prefer forward fixes.

## 7. Test matrix

| Area | Required tests |
|---|---|
| Legal documents | Unique type/version; published content immutable; retired versions remain readable |
| Age assessment | All three age bands; invalid/missing band; assessment cannot be silently overwritten |
| Guardian | Minor path requires guardian; adult path does not; expired/failed challenge rejected; raw code never persisted |
| Consent | Exact version captured; optional consent defaults false; guardian-only purpose rejects student actor; withdrawal appends event |
| Registration | Existing duplicate constraint preserved; no payment before required authorization; idempotent submission |
| Privacy request | Unauthorized access denied; guardian authority checked; status transitions constrained; due date tracked |
| Retention | Legal hold skips deletion; linked financial evidence preserved; Cloudinary deletion failure recorded |
| Audit | Sensitive admin actions recorded; denied attempts recorded; secrets and raw personal payloads excluded |
| Regression | Existing registration, Paystack, webhook, email outbox, workshops, souvenirs and certificates continue to pass |

## 8. Decisions still required

These cannot safely be guessed:

1. Legal controller identity and official privacy contact.
2. Whether KPX will apply guardian authorization to every under-18 registration or a narrower legally approved rule.
3. Whether exact DOB is necessary; default recommendation is not to collect it.
4. The required verification standard for guardian authority.
5. Retention periods for unpaid registrations, paid student records, proof-of-work, certificates, payment evidence, testimonials, outbox rows and uploaded media.
6. Which legal entity receives payments and is responsible for Paystack/Resend/Cloudinary/hosting contracts.
7. Whether students under 18 may independently submit testimonials or media, and what guardian approval plus student assent is required.

## 9. Explicit non-goals

This proposal does not:

- create student login/password accounts;
- claim that KPX is currently NDPA-compliant;
- establish that KPX qualifies for a statutory child-data exception;
- decide legal retention periods;
- authorize publication of student work or likeness;
- automatically delete or anonymize historical records;
- modify production data or vendor settings.

## 10. Source files reviewed

- `prisma/schema.prisma`
- `package.json`
- `README.md`

The audit is limited to repository source. It is not a production database inspection, penetration test, vendor-contract review or legal opinion.
