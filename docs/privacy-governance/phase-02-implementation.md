# Phase 02 — Governance database foundation

**Status:** Prisma validation, clean-database migration and CI tests passed; final review pending  
**Date:** 3 December 2026  
**Branch:** `feat/privacy-governance-schema`  
**Migration:** `20261203090000_add_privacy_governance_core`

## Implemented in this change

- Added legal-document version records with content hash and publication state.
- Added one age-band assessment per registration; no DOB field.
- Added registration-scoped guardian contact and relationship records.
- Added hashed guardian verification challenge storage.
- Added document-linked, purpose-specific consent events.
- Added privacy request intake and assignment records.
- Added inactive-by-default retention policies and execution history.
- Added administrative audit events with actor snapshots.
- Added PostgreSQL triggers preventing UPDATE/DELETE of consent and admin audit evidence.
- Added a trigger preventing published legal-document content/identity changes and reactivation of retired versions.
- Added contact, challenge-attempt, content-hash and retention-policy checks.
- Added restrictive foreign keys to protect linked registration/consent evidence.

## Explicitly not implemented

- Registration API/service enforcement.
- Guardian verification delivery or proof of legal authority.
- Legal document publishing APIs.
- Privacy request endpoints or export/deletion handlers.
- Retention worker or active retention schedules.
- Admin audit middleware/instrumentation.
- Frontend age/guardian/consent UI.
- Any historical data backfill or production migration.

## Validation

CI validation completed on GitHub Actions (3 December 2026). The checks below passed:
- `npx prisma validate` and `npx prisma generate`.
- Apply all migrations to a clean disposable PostgreSQL 16 database and verify migration status.
- Run `src/modules/governance/governance.schema.database.js` for trigger and check-constraint behaviour.
- Run the existing backend CI test suite.

Still outstanding: migration rollback/recovery rehearsal, migration against a disposable copy of the current schema, and final human review. CI did not touch production.

## Review checklist

- [x] Prisma validation and client generation.
- [x] Clean disposable PostgreSQL migration apply and migration-state verification.
- [x] Constraint and append-only trigger integration tests.
- [x] Existing backend regression suite.
- [x] Confirm no registration/payment service semantics changed in this PR.
- [x] Initial review of data minimization and metadata fields.
- [ ] Rollback/recovery rehearsal.
- [ ] Migration rehearsal against a disposable copy of the current database schema.
- [ ] Final human review before merge.
