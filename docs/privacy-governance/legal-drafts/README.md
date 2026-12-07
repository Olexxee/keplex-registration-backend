# Legal document drafts — not approved for publication

These documents are working drafts prepared from the backend data inventory and requirements supplied so far. They are not legal advice and must not be published as final policies until reviewed by qualified Nigerian privacy/IP counsel and completed by KPX Academy.

## Draft register

| Draft | Registry type | Current state | Publication blockers |
|---|---|---|---|
| Privacy notice | PRIVACY_NOTICE | Draft | Controller identity, contact details, processor locations/agreements, retention schedule, cookie inventory |
| Student terms | STUDENT_TERMS | Draft | Course delivery/access rules, refund/cancellation terms, conduct rules, certificate requirements, governing-law review |
| Guardian authorization | GUARDIAN_AUTHORIZATION | Draft | Controller identity/contact, legal review of age/authority process and guardian language |
| Refund and cancellation | REFUND_POLICY | Draft | Academy must decide actual cancellation windows, refund amounts, transfer rules and timelines |
| Copyright and IP | COPYRIGHT_POLICY | Draft | Verify instructor/contractor assignments, third-party licences and student-work licence policy |
| Media release | MEDIA_RELEASE | Draft | Specify channels, retention, withdrawal process, and whether minors' media will be accepted |
| Marketing notice/consent | MARKETING_NOTICE | Draft | Identify channels, sender identity, unsubscribe process and consent evidence |
| Cookie notice | COOKIE_NOTICE | Conditional | Publish only after auditing actual cookies, analytics, pixels and consent-management requirements |

## Production facts verified on 5 December 2026

The production Neon database's `OrganizationProfile` record currently contains:

| Field | Verified value | Publication treatment |
|---|---|---|
| Organization display name | KPX Academy | May be used as the public-facing name; it does not establish the legal entity |
| Public contact email | info@kpxacademy.com.ng | Confirm whether this is also the privacy/DPO contact |
| Telephone | +2348101064798 | Confirm that it is an appropriate privacy/support channel |
| WhatsApp | +23409074250660 | Stored value has a questionable international format; verify before publication |
| Address | Ile-Ife, Osun State, Nigeria. | Locality only; not a complete registered/business postal address |

The production backend configuration and application code identify these technical providers:

- Paystack — payment initialization and verification.
- Resend — transactional email delivery.
- Cloudinary — media/file storage and delivery.
- Render — backend API hosting.
- Neon — PostgreSQL database hosting.

The production Render backend service is configured in the Oregon, USA region. The production Neon database project reports region `aws-us-east-2` (Ohio, USA). These are verified infrastructure-region settings, not a complete map of provider processing or support access. The exact provider legal entities, data-processing roles, subprocessors, other data locations, support access locations, contracts and international-transfer safeguards are **not** established by the code/configuration inventory. They must be verified from the provider accounts and contracts before the Privacy Notice is approved.

The production database was inspected read-only on 5 December 2026:
- `LegalDocument`: 0 rows.
- `ConsentEvent`: 0 rows.
- `RetentionPolicy`: 0 rows.

Therefore, no legal document is currently registered or published in production, no consent events have been recorded there, and no retention policy has been configured there. This is consistent with the registration publication blocker.

## Required facts and decisions before publication

1. Full registered legal name of the data controller/contracting entity, and confirmation whether KPX Academy is a trading name.
2. Complete registered/business postal address and the Academy's designated privacy contact.
3. Whether a Data Protection Officer or designated privacy/compliance representative has been appointed.
4. Provider legal entities, controller/processor roles, subprocessors, processing countries, support-access locations and signed data-processing terms for Paystack, Resend, Cloudinary, Render and Neon.
5. Documented NDPA sections 41–43 transfer mechanism and safeguards for any processing outside Nigeria.
6. Live production cookie/local-storage/analytics/pixel/embedded-service inventory and consent behavior; confirm or implement a prominent homepage accept/decline cookie notice in line with GAID 2025 Articles 7(l) and 19.
7. Approved retention policies for registrations, payment/accounting records, guardian records, consent evidence, email outbox records, certificates, proof uploads, workshop/souvenir records, security logs, privacy requests and testimonials.
8. Refund, cancellation, course-transfer and course-rescheduling decisions.
9. Student-work ownership/licensing policy and signed instructor/contractor IP assignments.
10. Whether KPX Academy will ever publish identifiable images/testimonials of students under 18, and the separate permission and withdrawal process.
11. The Academy's under-18 policy, legal authority verification standard and escalation process where guardian authority is uncertain.
12. Certificate eligibility, completion, proof-of-work, appeal and revocation rules.
13. The applicable complaint escalation and dispute-resolution process.
14. Any NDPC registration/filing obligations applicable to the Academy's controller/processor classification and processing scale.
15. Determine whether the Academy is a data controller/processor of major importance and whether DPO designation and publication of DPO contact details are required.
16. Complete and document DPIA screening for processing involving children, guardian records, payments and uploaded student work/media; complete a DPIA if the NDPA section 28/GAID 2025 Article 28 threshold is met.

## Publication controls

The backend legal-document service creates drafts with a SHA-256 content hash and blocks submission for review while unresolved placeholders remain. The controlled lifecycle is now:

`DRAFT → IN_REVIEW → APPROVED → PUBLISHED → RETIRED`

Only an authenticated `SUPER_ADMIN` may approve, publish or withdraw a version. Approval requires affirmative attestations for qualified Nigerian legal counsel review, privacy/compliance review and Academy factual verification, plus an internal approval-reference value. The reference is an audit pointer, not independent proof of legal advice. Every transition is recorded in append-only administrator audit history. Content becomes immutable after submission for review; a reviewer can return it to draft with a reason. Published and retired versions cannot be rewritten or reactivated.

The production registry is empty as of 5 December 2026. Do not insert these working drafts as `PUBLISHED`. Complete all blockers, obtain qualified legal review, create a new version, submit it for review, record the approval attestations and then publish it through the admin workflow. Production publication remains a separate, deliberate Academy decision.
