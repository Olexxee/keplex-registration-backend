# Phase 04.1 — Legal document review, approval and registration readiness

**Status:** Backend implementation merged and deployed; production migrations remain pending. Frontend PR #94 remains open and must not be merged/deployed until the production migrations are applied and the backend API is verified. No legal document has been published.  
**Last updated:** 7 December 2026  
**Backend merge commit:** `6c1dae1500d7637511178d0c0bfad9243fd49430`  
**Frontend branch:** `fix/legal-registration-readiness` (PR #94)

## 1. Audit findings

The application already had a legal-document registry, SHA-256 content hashes, immutable published content, audit events, public document retrieval, version-linked consent events and guardian registration checks. The earlier workflow nevertheless allowed an administrator to publish directly from `DRAFT`. The interface described legal review but the backend did not enforce review or approval states.

The frontend also treated all three document types as mandatory for every student. That incorrectly made an adult registration depend on `GUARDIAN_AUTHORIZATION`, even though the backend's existing rule correctly requires guardian authorization only for students under 18.

### Production state verified read-only on 5 December 2026

- Render backend service: `keplex-registration-backend`, branch `main`, deployed commit `6c1dae1500d7637511178d0c0bfad9243fd49430` (deploy succeeded 7 December 2026).
- Neon project: `kpx-academy`, production branch `br-sweet-paper-bdkxwee7`.
- Existing governance migration `20261203090000_add_privacy_governance_core` is applied.
- `LegalDocument`: 0 rows.
- `ConsentEvent`: 0 rows.
- `RetentionPolicy`: 0 rows.
- No legal document is currently registered or published in production. The registration blocker is therefore valid.

The production organization profile lists KPX Academy, `info@kpxacademy.com.ng`, `+2348101064798`, WhatsApp `+23409074250660`, and `Ile-Ife, Osun State, Nigeria.` These are public profile values only. They do not prove the legal controller identity, registered office, privacy contact designation or correctness of the WhatsApp number.

### Technical providers identified

- Paystack — payment initialization and verification.
- Resend — transactional email delivery.
- Cloudinary — media/file storage and delivery.
- Render — backend API hosting.
- Neon — PostgreSQL database hosting.

Provider legal entities, subprocessors, processing countries, support-access locations, processor/controller roles, contracts and international-transfer safeguards remain to be confirmed.

## 2. Legal and compliance review basis

The drafts and workflow were checked against the Nigeria Data Protection Act 2023, including:

- Sections 24–25: processing principles and lawful bases.
- Section 26: valid consent, affirmative action and withdrawal.
- Section 27: information to data subjects before collection.
- Section 28: DPIA where processing is likely to result in high risk.
- Section 31: children or persons lacking legal capacity; parent/legal guardian consent where the controller relies on consent, and appropriate age/consent verification.
- Sections 34–38: data subject rights.
- Sections 39–40: security and personal data breach response, including the 72-hour Commission notification where the statutory risk threshold is met and communication to individuals where high risk exists.
- Sections 41–43: international transfers.
- Section 44: registration of data controllers/processors of major importance; section 45: related fees and levies.
- Section 46: complaints to the Commission.

The NDPC General Application and Implementation Directive (GAID) 2025 was also considered, including Article 11 (DPO designation for controllers/processors of major importance), Article 16–18 (lawful bases and consent), Article 19 (cookies and tracking tools), Article 27 (information to data subjects), Article 28 (DPIA), Article 33 (breach notification), Article 34 (data-processing agreements) and Article 45 (cross-border transfers).

Official sources:
- [Nigeria Data Protection Act 2023 — NDPC official PDF](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf)
- [NDPC General Application and Implementation Directive 2025 — official PDF](https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf)

This is an engineering compliance mapping, not a legal opinion. Counsel must validate the Academy's facts, lawful-basis mapping, age/guardian approach, consumer terms, refund rules, transfer basis and statutory obligations.

## 3. Legal draft documents

Working drafts are maintained in Git:

- `docs/privacy-governance/legal-drafts/privacy-notice.md`
- `docs/privacy-governance/legal-drafts/student-terms.md`
- `docs/privacy-governance/legal-drafts/guardian-authorization.md`
- `docs/privacy-governance/legal-drafts/README.md`

All three drafts are versioned as `0.1.0-draft`, not effective and not approved. They distinguish verified public profile facts from the unconfirmed legal identity and business facts. They identify Paystack, Resend, Cloudinary, Render and Neon as technical integrations without inventing their contractual roles or transfer safeguards.

The drafts explicitly retain publication blockers for:
- full legal controller/contracting entity and complete registered address;
- designated privacy contact and DPO status;
- provider contracts, subprocessors and processing/transfer locations;
- approved retention periods;
- live cookie/analytics inventory;
- refund/cancellation and rescheduling rules;
- conduct and disciplinary process;
- certificate and completion criteria;
- IP ownership/licensing and student work permissions;
- complaint and dispute-resolution procedures;
- legal review of child/guardian verification and consent wording.

No emergency-contact field is claimed: the current registration form does not collect one. Guardian mailbox verification is expressly described as proof of mailbox access, not proof of identity or guardianship.

## 4. Database changes

Two additive migrations are introduced:

1. `20261205140000_add_legal_document_review_approval_workflow`
   - Adds `IN_REVIEW` and `APPROVED` to `LegalDocumentStatus`.
   - Kept separate from later statements so PostgreSQL commits new enum labels before they are referenced.

2. `20261205141000_add_legal_document_review_metadata`
   - Adds `submittedAt`, `reviewedAt`, `approvedAt` and `retiredAt`.
   - Replaces the legal-document transition guard.
   - Freezes document identity/content after review submission.
   - Restricts transitions to the supported lifecycle.
   - Rejects direct insertion of a legal document in any state other than `DRAFT`.

Existing historical `DRAFT`, `PUBLISHED` and `RETIRED` rows are not rewritten. Existing consent and administrator audit evidence remain append-only. Migrations have **not** been applied to production. A read-only schema inspection on 7 December 2026 confirmed that `LegalDocument` still has only the pre-04.1 columns (`id`, `documentType`, `version`, `title`, `content`, `contentHash`, `status`, `effectiveAt`, `publishedAt`, `createdAt`, `updatedAt`); the new review timestamp columns are absent. The two migration names are also absent from `_prisma_migrations`. Do not merge/deploy frontend PR #94 or rely on the new legal-document endpoints until both migrations have been applied and verified.

## 5. Controlled document lifecycle

`DRAFT → IN_REVIEW → APPROVED → PUBLISHED → RETIRED`

- `ADMIN` and `SUPER_ADMIN`: create and edit drafts, submit drafts for review, view document register and audit history.
- `SUPER_ADMIN` only: request changes, approve, publish and withdraw.
- Submission checks the content hash, rejects unresolved bracketed placeholders/TODO/TBD markers, requires document-type-specific headings, requires a registry effective date for the three registration documents, and verifies that the content's Version and Effective date lines match the registry metadata.
- Content becomes immutable after submission. A reviewer can return a document to `DRAFT` with a reason; a new review submission is then required.
- Approval requires three explicit attestations: qualified Nigerian legal counsel review, privacy/compliance representative review and Academy factual verification, plus an internal approval-reference value.
- The reference is an audit pointer and administrator attestation, not independent proof of legal advice or regulatory approval.
- Publication is a separate action after approval.
- Published content cannot be edited. Withdrawal records `retiredAt`; historical acceptance records remain intact. Retired versions cannot be reactivated.
- Every transition is written to append-only `AdminAuditEvent` history with actor name/role snapshots, action, metadata and timestamp.

The status `APPROVED` represents the authorized administrator's recorded approval workflow. It must not be described as an AI legal approval or as a substitute for the underlying counsel/compliance review.

## 6. API endpoints

All paths below are relative to `/api`.

### Public

| Method | Path | Purpose |
|---|---|---|
| GET | `/legal-documents/registration` | Return currently effective published registration documents and readiness |
| GET | `/legal-documents/public/:documentType` | Return the current effective published version of one supported document type |

Registration readiness response includes:
- `requiredTypes`: `PRIVACY_NOTICE`, `STUDENT_TERMS`;
- `missingTypes`: unavailable common requirements;
- `conditionalRequiredTypes`: `GUARDIAN_AUTHORIZATION`;
- `conditionalMissingTypes`: unavailable guardian document for under-18 registration.

The public endpoints return only effective `PUBLISHED` versions. Draft, in-review, approved-but-unpublished and retired rows are never returned.

### Administrator

All administrator endpoints require an authenticated session.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/legal-documents/admin` | ADMIN, SUPER_ADMIN | List all versions |
| POST | `/legal-documents/admin` | ADMIN, SUPER_ADMIN | Create draft |
| PATCH | `/legal-documents/admin/:id` | ADMIN, SUPER_ADMIN | Edit a draft only |
| POST | `/legal-documents/admin/:id/submit-for-review` | ADMIN, SUPER_ADMIN | Submit draft |
| POST | `/legal-documents/admin/:id/request-changes` | SUPER_ADMIN | Return in-review version to draft |
| POST | `/legal-documents/admin/:id/approve` | SUPER_ADMIN | Record review attestations and approve |
| POST | `/legal-documents/admin/:id/publish` | SUPER_ADMIN | Publish an approved version |
| POST | `/legal-documents/admin/:id/retire` | SUPER_ADMIN | Withdraw a published version |
| GET | `/legal-documents/admin/:id/history` | ADMIN, SUPER_ADMIN | Read immutable audit history |

Approval request body:

```json
{
  "legalCounselReviewConfirmed": true,
  "privacyReviewConfirmed": true,
  "academyFactsVerified": true,
  "approvalReference": "internal-review-record-reference"
}
```

Change-request body:

```json
{
  "reason": "Explain the specific changes required before resubmission."
}
```

### Registration blocker errors

Checkout returns HTTP 409 with safe structured details, for example:

```json
{
  "success": false,
  "message": "Required registration legal documents are not currently published",
  "details": [
    {
      "code": "LEGAL_DOCUMENT_UNAVAILABLE",
      "documentType": "PRIVACY_NOTICE",
      "requiredFor": "ALL_REGISTRATIONS"
    }
  ]
}
```

Public retrieval of an unavailable document returns a structured `LEGAL_DOCUMENT_UNAVAILABLE` detail with the document type.

## 7. Registration and consent behavior

### Adult student (18+)

- Must have the current Privacy Notice and Student Terms.
- Must affirmatively acknowledge the Privacy Notice and accept Student Terms.
- Guardian details and Guardian Authorization are not required.
- Backend verifies the submitted document IDs against the current effective published versions.
- Consent events preserve registration ID, exact legal-document ID/version, actor type, purpose and capture timestamp.

### Minor student (under 18 under the current Academy rule)

- Must have all three current effective published documents.
- Must provide guardian name, email and relationship.
- Guardian email challenge must be completed before payment initialization can proceed.
- Guardian must separately acknowledge the Privacy Notice, accept Student Terms and authorize registration.
- The backend verifies the exact submitted document IDs and the guardian challenge state.
- Guardian authorization is linked to the student registration and the exact authorization document version.
- Mailbox verification does not establish legal identity or guardianship.

The frontend readiness helper handles both the earlier combined `missingTypes` response and the new split common/conditional response. It filters Guardian Authorization from adult blockers but never filters it for minors. The backend remains authoritative.

No consent checkbox is preselected. Consent evidence is append-only and linked to the exact document row. Repeated checkout attempts do not create duplicate consent grants for the same registration/document/purpose.

## 8. Frontend integration

The admin legal-document page now includes:
- draft creation/editing;
- complete-document preview;
- submit-for-review;
- Super Admin approval checklist and internal review reference;
- return-to-draft with review reason;
- publish only after approval;
- withdraw published versions;
- publication and transition timestamps;
- audit history;
- separate adult and minor registration-readiness indicators.

The public registration page continues to display the actual published document content and version before acknowledgement. Its readiness check now applies the guardian document only to minors.

## 9. Test coverage and validation

Updated/added coverage includes:
- draft creation and hash calculation;
- rejection of incomplete document section sets, unresolved single- and double-bracket placeholders, missing effective dates and version/date mismatches;
- direct publication from draft rejected;
- review submission;
- ADMIN approval denied;
- SUPER_ADMIN approval and publication;
- approval evidence required by validation;
- request-changes and resubmission;
- published-content immutability;
- direct insertion of a non-draft document rejected by PostgreSQL;
- withdrawal timestamp and no reactivation;
- append-only audit history;
- adult/minor legal readiness regression tests;
- existing guardian verification and version-linked consent integration tests.

Required validation before merge:
- `npx prisma validate`
- `npm run prisma:generate`
- `npx prisma migrate deploy` against the CI PostgreSQL service
- `node --test src/modules/governance/legalDocuments/legalDocument.database.js`
- `node --test src/modules/governance/governance.schema.database.js`
- `node --test src/modules/registration/guardian-registration.database.js`
- frontend `npm test`, TypeScript and production build, and ESLint for changed files.

**Backend validation:** Backend CI passed on PR head `d91f11ab3e4ee9d7306d9104718ef119054e4039` and again on merged commit `6c1dae1500d7637511178d0c0bfad9243fd49430` (7 December 2026). Souvenir migration/schedule integration validation also passed on the merged commit. Frontend CI passed on PR #94 head `30bbe5b6384a4925756a48f41dce289f1a294933`. PR #94 remains open. Production migrations have not been applied. Do not merge/deploy the frontend before the backend migration and API are live.

## 10. Production publication procedure

1. Backend PR #71 is merged. Confirm the merged backend commit and its Render deployment are healthy.
2. Apply the two additive migrations to the production Neon branch using the repository's approved production migration procedure. The migrations are not yet present in production.
3. Verify both migration records, the new columns, the database transition triggers and the public/admin API endpoints. Only then merge frontend PR #94 and allow Vercel to deploy it.
4. Confirm the Academy's legal identity, registered address, privacy contact, provider agreements, transfer safeguards, retention schedule, cookie inventory and business policies.
5. Have qualified Nigerian legal counsel review all three exact draft versions.
6. Have the privacy/compliance representative complete the data-protection review.
7. Academy factual owners verify every Academy-specific statement.
8. Create new legal-document versions through the admin UI; do not copy the draft files directly into production as published records.
9. Submit each version for review, record the approval attestations/reference, then have a SUPER_ADMIN publish each version deliberately.
10. Verify the public endpoints return the exact published versions and hashes.
11. Test adult and minor registration separately, including unpublished-document and guardian-verification failure cases.
12. Confirm that no document is published merely to clear a blocker. If any required document is not ready, registration remains blocked.

## 11. Outstanding Academy decisions

Publication remains blocked until the Academy supplies or approves:
- full legal controller/contracting identity and complete address;
- designated privacy contact and DPO designation/status;
- processor contracts, provider locations and international-transfer safeguards;
- retention periods by record category;
- cookie/analytics inventory;
- refund, cancellation and rescheduling policy;
- acceptable-conduct and disciplinary process;
- certificate and proof-of-work criteria;
- IP rights and student-work licence policy;
- complaint escalation and dispute-resolution process;
- legal position on child age thresholds, guardian authority and verification;
- internal evidence reference for each legal review.

Technical readiness and legal approval are separate release gates.
