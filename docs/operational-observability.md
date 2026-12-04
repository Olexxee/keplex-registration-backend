# Operational observability

## HTTP health endpoints

- `GET /health` is a liveness check. It confirms the HTTP process is responding and does not depend on PostgreSQL.
- `GET /ready` is a readiness check. It executes a lightweight PostgreSQL query and returns HTTP 503 when the database is unavailable.

Keep Render's process health check pointed at `/health`. Do not make the liveness probe depend on PostgreSQL: a database outage should not trigger a restart loop. Use `/ready` for deployment verification and external operational checks.

## Request correlation and API error logs

Every request receives a server-generated UUID in the `X-Request-Id` response header. The API error middleware emits one-line JSON records with:

- `event`, `level`, `requestId`
- HTTP method and path (query string excluded)
- HTTP status, error class and safe error code where available

Do not add request bodies, authorization headers, cookies, query strings, raw exception messages or stack traces to production logs. Use the request ID when correlating a client report with Render logs.

## Readiness verification after deployment

1. Open `https://keplex-registration-backend.onrender.com/health`; expect HTTP 200 and `status: alive`.
2. Open `https://keplex-registration-backend.onrender.com/ready`; expect HTTP 200 and `status: ready`.
3. If readiness returns HTTP 503, inspect Render logs using the request ID and the `health.database_check_failed` event. Do not expose database URLs or credentials in support messages.
4. Confirm a representative API request returns an `X-Request-Id` response header.

## Incident handling

- **HTTP process unavailable:** inspect the latest Render deployment and startup logs; confirm the service is listening and database initialization completed.
- **Liveness succeeds but readiness fails:** investigate Neon availability, connection limits and the configured pooled runtime connection. Do not repeatedly restart the service as a substitute for diagnosing the database.
- **Unexpected API 500:** use the response's `X-Request-Id` to locate the structured `http.request_error` record. The production log intentionally omits exception messages and stacks; use a safe reproduction and test environment for deeper diagnosis.
- **Sensitive value appears in logs:** treat it as a potential credential/privacy incident, restrict access to the affected logs, rotate exposed credentials where applicable, and fix the emitting code before continuing.

## Scope and limitations

These endpoints do not yet provide queue-depth, email-worker heartbeat, Paystack webhook lag, provider delivery, database latency or application performance metrics. The email worker and webhook operational controls are separate follow-up work. A successful `/ready` response proves only that the API can execute a simple query against PostgreSQL; it does not prove that every dependent service is healthy.
