# Privacy Governance — Implementation

**Repository:** `Olexxee/keplex-registration-backend`  
**Programme status:** In progress  
**Current phase:** Phase 02 — governance database foundation

## Initial child-protection rule

Every student declared under 18 must complete verified guardian authorization before payment initialization. There is no automatic 13–17 exception. This is a conservative engineering rule pending Nigerian legal review, not a legal conclusion. The rule is not enforced by this schema-only change.

## Implementation status

- [x] Baseline schema/data-flow audit and risk register documented.
- [x] Governance model proposal documented.
- [x] Additive Prisma models drafted.
- [x] PostgreSQL migration drafted.
- [x] Database-level append-only safeguards drafted for consent and admin audit evidence.
- [ ] Prisma schema validation and generated-client verification.
- [ ] Migration rehearsal against disposable PostgreSQL.
- [ ] Automated database constraint and trigger tests.
- [ ] Review generated SQL, constraints and deletion behaviour.
- [ ] Registration service enforcement (Phase 03).

## Safety rules

1. No historical consent or guardian authorization is fabricated.
2. No exact date of birth is collected by this schema.
3. No student authentication model is introduced.
4. Guardian contact is scoped to an individual registration.
5. Challenge secrets are represented only by hashes.
6. Consent and administrative audit evidence are append-only at the database boundary.
7. Published legal-document content and identity are immutable; retirement does not erase prior versions.
8. Registration deletion is restricted while age, guardian or consent evidence remains linked.
9. Privacy requests detach from a deleted registration rather than being deleted with it.
10. Retention policies default to inactive; no retention period is assumed.
11. No production migration is part of this change.

## Migration

`prisma/migrations/20261203090000_add_privacy_governance_core/migration.sql`

This additive migration creates governance enums, tables, indexes, foreign keys, check constraints and evidence-protection triggers. It does not alter existing registration, payment, workshop, certificate or email-outbox rows.

Do not deploy until Prisma validation, disposable-database migration rehearsal, SQL review, regression tests, and backup/recovery review are complete.

## Next steps

1. Validate the Prisma schema and generate the client.
2. Test migration application and trigger/check-constraint behaviour on disposable PostgreSQL.
3. Add governance service and validator modules using existing repository conventions.
4. Enforce guardian authorization and legal acceptance before payment for every under-18 registration.
5. Continue privacy requests, retention, legal publication and IP governance in later phases.

This documentation is not a legal opinion or a declaration of NDPA compliance.
