# Phase 02 — Governance database foundation

**Status:** Code and migration drafted; validation pending  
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

The repository write has not yet been validated by a local Prisma CLI or PostgreSQL instance. Required before merge:
- `npx prisma validate`
- `npx prisma generate`
- Apply migration to an empty disposable PostgreSQL database.
- Apply migration to a disposable copy matching the current schema.
- Verify all triggers, checks and FK deletion behaviour.
- Run the existing `npm test` suite.
- Review schema/migration parity.

## Review checklist

- [ ] Prisma validation and client generation.
- [ ] Migration apply/recovery rehearsal.
- [ ] Constraint and append-only trigger tests.
- [ ] Existing regression suite.
- [ ] Confirm no accidental changes to payment/registration semantics.
- [ ] Review data minimization and metadata fields.
