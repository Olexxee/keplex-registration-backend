# Phase 05 — Privacy request intake and case workflow

**Status:** Backend intake/case workflow and frontend public/admin UI implemented; backend CI and database integration tests passed; frontend CI pending  
**Branch:** feat/privacy-request-workflow  
**Date:** 3 December 2026

## Public intake

POST /api/privacy-requests accepts:
- request type (access, correction, erasure, restriction, objection, portability, consent withdrawal or complaint);
- requester type (student, guardian, former student or other);
- requester name and email;
- optional details, maximum 5,000 characters.

The endpoint returns a request reference and received status. It does not expose an internal request ID or permit the public caller to assign a registration ID. Intake is limited to five requests per hour per client IP, in addition to the global API limiter.

The form should warn users not to include passwords, payment card details, identity document numbers or unnecessary sensitive information. There are no file attachments in this phase.

## Admin workflow

Admin-only endpoints:
- GET /api/privacy-requests/admin — filtered and paginated case list.
- GET /api/privacy-requests/admin/:id — case details.
- PATCH /api/privacy-requests/admin/:id — triage, assignment, identity verification, due date and resolution updates.

The workflow supports:
- RECEIVED
- IDENTITY_CHECK
- IN_REVIEW
- AWAITING_INFORMATION
- APPROVED
- PARTIALLY_APPROVED
- REJECTED
- COMPLETED

The service enforces status transitions. A request cannot move into substantive review or approval until identity/authority has been verified. Rejection requires a reason; completion requires a resolution summary. A rejected unverified request may be closed with a documented reason.

## Identity and authority checks

Identity is not treated as verified merely because a person submitted a form or controls an email address. An admin must record a verification method and timestamp before moving a case into IN_REVIEW or APPROVED/PARTIALLY_APPROVED.

Supported method labels:
- email reply;
- known account channel;
- manual document review;
- guardian authority check;
- other.

The identity verification note must describe the method without copying identity documents, government ID numbers, passwords or other unnecessary secrets into the request record. Do not upload identity documents to this workflow.

## Audit and data minimization

- Public intake creates an append-only AdminAuditEvent with request reference and request type, but no requester details in audit metadata.
- Admin updates create append-only audit events with actor name/role snapshots and status transitions.
- Request details are limited to 5,000 characters.
- Identity verification notes are limited to 2,000 characters.
- No automatic erasure, export, correction or restriction action is executed by this workflow.
- Due dates are not auto-calculated because the Academy's applicable legal deadline and any extension rules must be confirmed by counsel. Admins must set dueAt using the approved operational rule.

## Not implemented yet

- Email receipt/verification and secure requester identity challenge.
- Secure access export generation and delivery.
- Correction execution.
- Erasure/restriction/objection execution with legal-hold and accounting-record review.
- Consent withdrawal processing against active services and marketing lists.
- Requester status portal or email notifications.
- Admin frontend case-management page.

The request record is a case-management workflow, not proof of compliance by itself. Each request still requires a lawful, documented decision and execution.
