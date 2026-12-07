# Phase 04 — Legal document governance and drafting

**Status:** Initial backend registry and frontend legal/registration UI are merged. Production has no legal-document records. The initial direct-from-draft publication path is being replaced by the controlled Phase 04.1 review/approval workflow.  
**Branch:** feat/legal-document-governance  
**Date:** 3 December 2026

> **Supersession note:** This document records the initial registry implementation. Its original publication endpoint and any direct-from-draft workflow are superseded by [Phase 04.1](phase-04.1-legal-publication-and-registration-readiness.md), which requires a separate review, independent Super Admin approval, publication and database-enforced transition safeguards.

## Implemented in this phase

- Admin-only legal document draft listing, creation and editing.
- Server-generated SHA-256 content hashes.
- Publication blocked when content contains common unresolved placeholders or is too short.
- Published document identity/content remains immutable through the Phase 02 PostgreSQL trigger.
- Published documents can be retired; retired versions cannot be reactivated.
- Admin audit events record draft creation, draft update, publication and retirement, including actor name/role snapshots.
- Public registration-document endpoint returns the latest effective published versions of PRIVACY_NOTICE, STUDENT_TERMS and GUARDIAN_AUTHORIZATION, and identifies missing document types.
- Public single-document endpoint serves the latest effective published version of any supported legal-document type.
- No delete endpoint is provided for legal documents.

## API

- GET /api/legal-documents/registration — public current registration documents and missing types.
- GET /api/legal-documents/public/:documentType — public current effective version for a legal-document type.
- GET /api/legal-documents/admin — admin document register.
- POST /api/legal-documents/admin — create a DRAFT.
- PATCH /api/legal-documents/admin/:id — edit a DRAFT only.
- POST /api/legal-documents/admin/:id/publish — publish a reviewed DRAFT.
- POST /api/legal-documents/admin/:id/retire — retire a PUBLISHED version.

Publishing does not silently retire older versions. Future effective dates are supported; the public endpoint selects the latest published version whose effective date has arrived. Admins must retire superseded versions when appropriate.

## Working drafts created

- Privacy Notice
- Student Terms and Conditions
- Guardian Authorization
- Refund and Cancellation Policy
- Copyright and Intellectual Property Policy
- Optional Media and Testimonial Release
- Optional Marketing Consent
- Conditional Cookie Notice

These are drafts only. They are not inserted into the database, published or treated as legally approved.

## Facts and decisions still required

1. Controller's full legal name and business address.
2. Privacy contact email and DPO/designated privacy contact status.
3. Actual production hosting/database providers, processing countries and processor agreements.
4. Confirmed Paystack, Resend and Cloudinary processing terms and transfer safeguards.
5. Actual cookie, analytics and advertising technology inventory.
6. Retention periods by data category.
7. Refund, cancellation, transfer and rescheduling rules.
8. Certificate eligibility and course conduct rules.
9. Instructor/contractor copyright assignments and third-party asset licences.
10. Student-work licence policy and whether Academy may use student work.
11. Separate publicity/marketing policy for minors.

## Not yet implemented

- Final legal content approval and publication; no approved documents have been inserted or published.
- Confirmation of actual cookie/analytics inventory and whether a Cookie Notice is needed.
- Privacy request, retention, and copyright/IP operational workflows (Phases 05–07).
- Privacy requests, retention execution and copyright register.

## Safety boundary

Until the privacy notice, student terms and guardian authorization are reviewed and published, the registration endpoint reports the missing document types and both adult and under-18 checkout remain blocked. No placeholder documents should be published to make checkout appear functional.
