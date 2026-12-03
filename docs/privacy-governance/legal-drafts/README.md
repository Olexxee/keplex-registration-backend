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

## Required facts before publication

1. Academy's legal controller name (not only its trading/brand name).
2. Registered/business address and privacy contact email.
3. Whether a Data Protection Officer or designated privacy contact has been appointed.
4. Actual production hosting and database providers, processing countries, and processor contracts.
5. Cloudinary, Resend and Paystack data-processing terms and international-transfer position.
6. Actual cookie/analytics/advertising technology used on the website.
7. Retention periods for registrations, payment records, email outbox records, certificates, proof uploads, workshop/souvenir records, logs and testimonials.
8. Refund, cancellation, course-transfer and course-rescheduling decisions.
9. Student-work ownership/licensing policy and signed instructor/contractor IP assignments.
10. Whether KPX Academy will ever publish identifiable images/testimonials of students under 18.

## Publication controls

The backend legal-document service creates drafts with a SHA-256 content hash. It blocks publication while common unresolved placeholders remain. Publication creates a versioned immutable record and an append-only admin audit event. A new version must be created instead of editing a published document.

Do not insert these draft documents as PUBLISHED. Complete the placeholders, obtain legal review, then create and publish a new reviewed version through the admin legal-document API.
