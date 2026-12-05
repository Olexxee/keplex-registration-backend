# Privacy Governance — Implementation

**Repository:** `Olexxee/keplex-registration-backend`  
**Programme status:** In progress; legal publication and production readiness remain gated.  
**Current work:** Phase 04.1 — legal-document review, approval and age-aware registration readiness.

## Child and guardian rule

The current Academy registration policy requires guardian authorization for every student declared under 18. The application verifies access to the guardian email mailbox and records the guardian's affirmative authorization. Email verification does **not** independently prove legal identity or guardianship. The under-18 policy and verification standard remain subject to Nigerian legal review. Adult students do not require guardian authorization.

## Implementation status

| Phase | Scope | Status |
|---|---|---|
| 01 | Forensic data inventory, data-flow map and privacy risk register | Baseline completed; provider/production verification remains |
| 02 | Governance schema, additive migration, database safeguards and CI tests | Merged; production migration applied |
| 03 | Age assessment, guardian verification, affirmative authorization and Paystack gate | Backend/frontend merged and deployed; guardian mailbox verification is not proof of legal guardianship |
| 04 | Versioned legal documents, publication controls and student/guardian acceptance | Registry and initial public/admin UI merged; production registry is empty; working drafts remain unapproved |
| 04.1 | Explicit review/approval/publish workflow, publication audit and adult/minor readiness correction | In progress on review branches; CI and merge pending |
| 05 | Privacy request intake and manual case workflow | Intake and admin workflow implemented; fulfilment actions and statutory deadline automation remain |
| 06 | Retention schedules, legal holds, deletion/anonymization and execution audit | Framework exists; production has no active retention policies; operational schedule/approval remains |
| 07 | Copyright/IP register, instructor agreements and student-work permissions | Not complete |
| 08 | Frontend legal pages, registration UX, consent and guardian verification integration | Core pages, admin editor and registration flow implemented; Phase 04.1 workflow integration in progress |
| 09 | Security hardening: CSRF, refresh-token rotation, rate limits, audit instrumentation, file access | Core controls implemented; ongoing review |
| 10 | Vendor/processor review, incident/breach response, operational controls and launch assessment | Provider contract/transfer review and launch assessment remain |

Phases may overlap where dependencies permit. Legal acceptance and guardian authorization cannot be treated as complete until the applicable documents are approved and published. Technical workflow approval does not replace qualified legal review.

## Production status verified 5 December 2026

Read-only inspection of the production Neon database confirmed:
- `LegalDocument`: 0 rows.
- `ConsentEvent`: 0 rows.
- `RetentionPolicy`: 0 rows.

The production organization profile contains the public display name KPX Academy, public email `info@kpxacademy.com.ng`, phone `+2348101064798`, WhatsApp value `+23409074250660`, and address value `Ile-Ife, Osun State, Nigeria.` These values do not establish the full legal controller identity, registered address or designated privacy contact.

The backend configuration/code identifies Paystack, Resend, Cloudinary, Render and Neon integrations. Provider legal entities, subprocessors, processing locations, contracts and international-transfer safeguards remain to be verified.

## Safety rules

1. No historical consent or guardian authorization is fabricated.
2. No exact date of birth is collected by the current registration form.
3. No student authentication model is introduced.
4. Guardian contact is scoped to an individual registration.
5. Challenge secrets are represented only by hashes.
6. Consent and administrative audit evidence are append-only at the database boundary.
7. Legal document content becomes immutable after submission for review; published and retired versions cannot be rewritten or reactivated.
8. Registration deletion is restricted while age, guardian or consent evidence remains linked.
9. Privacy requests detach from a deleted registration rather than being deleted with it.
10. Retention policies default to inactive; production currently has no active retention policy records.
11. No production legal document has been published as part of this work.

## Migrations

- `prisma/migrations/20261203090000_add_privacy_governance_core/migration.sql` — applied in production.
- `prisma/migrations/20261205140000_add_legal_document_review_approval_workflow/migration.sql` — pending review and merge.
- `prisma/migrations/20261205141000_add_legal_document_review_metadata/migration.sql` — pending review and merge.

The new migrations add explicit review states, workflow timestamps, database transition protection and a trigger requiring new legal documents to begin as drafts. They do not backfill historical consent or publish any document.

## Phase documentation

- [Phase 03 backend implementation](phase-03-implementation.md)
- [Phase 04 legal document governance](phase-04-legal-document-governance.md)
- [Working legal drafts and outstanding Academy facts](legal-drafts/README.md)
- [Phase 04.1 legal publication and registration readiness](phase-04.1-legal-publication-and-registration-readiness.md)
- [Phase 05 privacy request intake and case workflow](phase-05-privacy-requests.md)

The public and admin privacy request UI is documented in the KPX Academy frontend repository at `docs/privacy-governance/phase-05-privacy-requests.md`.

This documentation is an engineering compliance mapping, not a legal opinion or a declaration that KPX Academy is fully compliant with the NDPA.
