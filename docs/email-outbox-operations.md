# Email outbox operations

## Delivery policy

The embedded worker polls every 5 seconds by default. Configure `EMAIL_OUTBOX_POLL_INTERVAL_MS` to change the interval and `EMAIL_OUTBOX_MAX_ATTEMPTS` to change the attempt ceiling (default 8).

Retry delays are exponential: 30 seconds, 60 seconds, 2 minutes and so on, capped at 6 hours.

- Network errors, timeouts, HTTP 429 and provider/server errors are retryable.
- Other HTTP 4xx responses are permanent for the current job. Repeating a request with an invalid recipient, sender or authorization configuration will not repair it.
- A job left in `PROCESSING` for more than 5 minutes is eligible for recovery by the next claim.
- Provider idempotency keys remain stable for each outbox job. Do not create a new job merely because the original delivery response was ambiguous.

Provider response bodies and raw exception messages are not written to new delivery failure summaries. The stored summary retains only safe status/code diagnostics.

## Queue health

Run this read-only query against the production database:

```sql
SELECT
  "status"::text AS "status",
  "type"::text AS "type",
  COUNT(*)::int AS "count",
  MIN("createdAt") AS "oldestCreatedAt",
  MIN("availableAt") FILTER (WHERE "status" = 'PENDING') AS "oldestPendingAt"
FROM "EmailOutbox"
GROUP BY "status", "type"
ORDER BY "status", "type";
```

Inspect stale processing jobs without selecting payloads or recipient information:

```sql
SELECT
  "id",
  "type"::text AS "type",
  "attempts",
  "lockedAt",
  "createdAt",
  "updatedAt"
FROM "EmailOutbox"
WHERE "status" = 'PROCESSING'
  AND "lockedAt" < NOW() - INTERVAL '5 minutes'
ORDER BY "lockedAt";
```

Inspect dead-letter jobs without reading their payload or raw historical error text:

```sql
SELECT
  "id",
  "type"::text AS "type",
  "attempts",
  "createdAt",
  "updatedAt"
FROM "EmailOutbox"
WHERE "status" = 'DEAD'
ORDER BY "updatedAt" DESC;
```

## Recovery procedure

1. Identify the failed job type and check the corresponding provider configuration and delivery domain.
2. For Resend failures, confirm the sender domain is verified and the sender address is authorized. Check provider-side delivery events using the provider dashboard.
3. Determine whether the provider accepted the message before attempting another send. A timeout does not prove that the provider rejected it.
4. Use the existing explicit resend action where one exists (for example, certificate resend creates a separate intentional delivery action). Do not manually reset a job to `PENDING` or edit `attempts` in production.
5. If no supported resend action exists for that job type, preserve the dead-letter record and escalate for a reviewed recovery path. There is currently no generic admin requeue endpoint.

## Worker architecture and known trade-off

The worker processes one job per poll and uses a PostgreSQL transaction-level advisory lock across delivery. This prevents multiple embedded workers from sending concurrently and preserves certificate revocation ordering, but it holds a database transaction open while the provider request runs. This is an intentional correctness-first trade-off for the current low-volume, single-instance deployment.

Do not remove the lock or move provider calls outside the transaction without first replacing the certificate revocation guarantee and adding lease-token fencing. The worker has a 120-second transaction timeout; certificate and provider requests also have bounded request timeouts/retries.

## Validation

- `src/modules/notifications/emailOutbox.errors.test.js` covers permanent/transient HTTP classification, safe error summaries and bounded backoff.
- `src/modules/notifications/emailOutbox.database.js` covers distinct concurrent claims, retry state changes and stale-job recovery.
## Admin operations endpoint

Authenticated `ADMIN` and `SUPER_ADMIN` users can request:

`GET /api/notifications/admin/email-outbox/summary`

The response includes:

- Worker enabled/running/polling state, configuration reason, start time, last poll/job/failure timestamps and safe failure class.
- Queue counts grouped by status and job type.
- Due pending and stale processing counts.
- Total dead-letter count and the latest 20 dead jobs, with safe failure categories.

The endpoint deliberately excludes job payloads, recipient addresses, provider response bodies and raw historical error text. It is read-only; it does not retry or mutate jobs. A worker status of disabled may be expected in local development; production delivery requires `EMAIL_OUTBOX_WORKER_ENABLED=true` and valid Resend configuration on the delivery service.
