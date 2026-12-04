# Administrator session security

## Scope

This phase hardens the existing cookie-based administrator session lifecycle. It does not change roles, permissions, login credentials, or administrator workflows.

## Refresh-token lifecycle

- Refresh tokens remain high-entropy opaque values; only SHA-256 hashes are stored.
- Each login creates an AdminSession and an AdminRefreshToken history row in one database transaction.
- Existing sessions are preserved by migration backfill: each session's current refreshTokenHash becomes its initial token-history row.
- Every successful refresh atomically marks the presented token as consumed, replaces the current session hash, and inserts the next token-history row.
- A consumed token remains identifiable after later rotations. Reuse revokes the entire session, so an attacker cannot keep using a newer token from the same token family after replay is detected.
- Concurrent refresh requests using one token cannot both succeed. The losing request is treated as token reuse and revokes the session. The frontend must serialize refresh requests through a single-flight promise before this backend change is deployed.
- Refresh does not extend the original absolute 30-day session expiry.

## Access-token lifecycle

- Access JWTs include the owning AdminSession ID.
- Protected requests verify the JWT and then load the corresponding session.
- Requests are rejected when the session is missing, expired, revoked, associated with another admin, or the admin is inactive / has changed role.
- This makes logout and session revocation effective immediately for protected requests, at the cost of one indexed database lookup per authenticated request.

## Migration and deployment

Apply the migration after the backend release is approved:

```powershell
npx prisma migrate deploy
npx prisma migrate status
```

Then deploy the backend. No existing session is intentionally invalidated by the migration; current refresh hashes are backfilled into token history.

## Explicit remaining work

This phase does not complete the full authentication security review:

- Cookie-authenticated state-changing requests now require an allowed Origin or Referer. The check runs after cookie parsing, uses the same allowlist as CORS, and covers login, refresh, logout, and other cookie-authenticated mutations. Bearer-only requests without ambient auth cookies are not subject to this CSRF check.
- Login-specific rate limiting and broader route-specific rate-limit review remain outstanding.
- Password reset / credential rotation and admin deactivation workflows require a separate lifecycle review.
- Authenticated browser regression tests must verify login, idle expiry, automatic refresh, logout, multi-tab behavior, and session revocation. Middleware unit tests cover allowed / rejected origins, Referer fallback, bearer-only requests, and safe methods.
- Refresh-token family replay is intentionally strict: a duplicate concurrent refresh can revoke the session. The frontend single-flight implementation is therefore a deployment dependency, not an optional optimization.
