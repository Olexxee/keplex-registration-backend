# Production release and rollback runbook

## Production service configuration

The production backend is the Render web service `keplex-registration-backend`:

- Repository: `Olexxee/keplex-registration-backend`
- Branch: `main`
- Auto-deploy: enabled on commits
- Build command: `npm install`
- Start command: `node server.js`
- Runtime: Node.js 22
- Deployment model: one Render web-service instance; the email worker is embedded in this process.

As last inspected on 4 December 2026, Render's `healthCheckPath` setting was empty. The application now exposes `GET /health`; configure Render's health check path as `/health` in the service settings. Keep this as a process liveness probe. Use `GET /ready` separately to verify PostgreSQL connectivity.

## Before a release

1. Confirm the intended commit is on `main` and all required GitHub checks are green.
2. Review the PR for schema changes, environment-variable changes, background-worker changes and external-provider effects.
3. If there is no Prisma migration, record that explicitly.
4. If there is a migration:
   - Confirm the production Neon project, branch and database before using the production environment file.
   - Confirm `DATABASE_URL` and `DIRECT_URL` target the same database and branch; use the pooled URL for runtime and direct URL for Prisma CLI operations.
   - Confirm an appropriate Neon restore point/backup is available and that the recovery procedure is understood.
   - Apply migrations from the backend repository with `npx prisma migrate deploy`.
   - Regenerate Prisma Client with `npm run prisma:generate`.
   - Verify the migration row and the expected tables, indexes and constraints using read-only SQL before relying on the new code.
5. Do not run `prisma migrate dev` against production.

The Render service currently has no migration release command configured. Do not assume a Git push applies database migrations. The application start command is `node server.js`.

## After deployment

1. Confirm the newest Render deployment is `live` on the exact expected commit SHA.
2. Check `GET /health` returns HTTP 200 with `status: alive`.
3. Check `GET /ready` returns HTTP 200 with `status: ready`. If it returns 503, investigate Neon connectivity and connection limits before restarting services.
4. Confirm representative API requests include an `X-Request-Id` response header.
5. As an authenticated admin, inspect `GET /api/notifications/admin/email-outbox/summary`:
   - Confirm the worker is enabled/running on the delivery service.
   - Investigate due pending, stale processing and dead-letter counts.
   - Do not expose raw email payloads or recipient details in incident reports.
6. Review Render logs for startup errors, database errors, worker poll failures and Paystack webhook failures.
7. Do not create a live payment merely to smoke-test deployment. Use the clean-PostgreSQL integration suite and non-financial health checks.

## Application rollback

For an application-only regression:

1. Identify the last known-good Render deployment and exact commit SHA.
2. Confirm whether any migration in the failed release changed the schema.
3. If the migration is backward-compatible with the old application version, redeploy the last known-good application commit through Render.
4. Verify the rollback deployment is live, then run `/health`, `/ready` and safe admin operational checks.
5. Preserve the failed deployment logs and request IDs for diagnosis.

A code rollback does not reverse a database migration. Do not delete rows from `_prisma_migrations`, manually edit migration history, or run `prisma migrate resolve` as a generic rollback mechanism.

## Database migration failure or incompatible schema

- Stop further application releases until the migration state is understood.
- Inspect `_prisma_migrations` and the actual schema. A failed migration may have partially applied depending on its transaction behaviour.
- Prefer a forward corrective migration when the schema can be repaired safely.
- Restore from a verified Neon restore point only under an explicit data-recovery decision, because restoring the database can discard writes made after that point.
- Reconcile registrations, payments, refunds, webhook receipts and email outbox records before reopening affected workflows.

Never assume that restoring the previous application commit restores the previous database state.

## Incident evidence and communication

Record:

- service name and deployment ID
- expected and actual commit SHA
- first observed time and affected endpoint
- request IDs (never raw tokens or full query strings)
- relevant structured log event names
- readiness result
- migration state, if applicable
- recovery action and verification result

Do not include production environment files, access tokens, webhook signatures, provider API keys, student data or raw email payloads in incident notes.
