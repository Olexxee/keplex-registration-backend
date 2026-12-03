# Phase 06 — Retention governance foundation

**Status:** Database foundation and guard tests drafted; operational workflow not implemented.

## Scope delivered in this phase

- Retention policies require documented approval before activation.
- The policy author and approver must be different administrators.
- Once approved, policy terms and approval evidence are immutable even after deactivation; create a new version for any change.
- Retention holds are created active, cannot be deleted, and can only be released through an update that records the releasing administrator, timestamp, and a meaningful reason.
- Retention execution records are append-only.
- Retention execution is database-enforced as dry-run only. A future phase must deliberately remove this guard, with separate approval and tests, before any destructive or irreversible retention action is possible.
- Admin actor foreign keys use restrictive deletion semantics where evidence must remain attributable.

## Explicitly not delivered

- No retention-policy CRUD or approval API.
- No legal-hold admin UI or endpoints.
- No scheduler, worker, deletion, anonymization, or restriction executor.
- No retention periods have been selected or activated.
- No production database migration or deployment has been performed.

## Required validation

1. Validate Prisma schema and generated client.
2. Apply the complete migration chain to a clean PostgreSQL database.
3. Rehearse migrations against a disposable restored copy of the current schema.
4. Run PostgreSQL integration tests for approval gates, immutability, hold lifecycle, dry-run enforcement, and foreign-key deletion behavior.
5. Review all retention periods, purposes, legal bases, exceptions, and record classes with qualified Nigerian privacy counsel before activating any policy.

## Safety boundary

A retention policy is not legally justified merely because the database can store it. Do not activate a policy or execute deletion/anonymization until the Academy has documented the purpose, lawful basis, retention trigger, period, exceptions, and any financial/accounting or child-protection preservation obligations. A legal hold must suspend any future retention action for its exact record.

The database schema is a technical control, not proof of NDPA compliance.
