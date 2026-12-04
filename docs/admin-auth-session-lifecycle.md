# Admin authentication session lifecycle

This document describes the administrator authentication contract.

## Login

1. The backend verifies the admin password and active account state.
2. It creates an AdminSession with a SHA-256 hash of a cryptographically random refresh token and a fixed 30-day absolute expiry.
3. The access JWT contains the admin ID, current role snapshot, token type, and session ID (sid).
4. Access and refresh tokens are set in HttpOnly cookies. The refresh cookie is scoped to /api/auth.

## Refresh and replay handling

- Every successful refresh replaces the stored refresh-token hash using a conditional update that requires the exact current hash, an unrevoked session, and an unexpired session.
- The consumed hash is written to AdminSessionRefreshToken in the same database transaction as the replacement hash.
- Only one concurrent request can consume a given token.
- A request using a previously consumed token is treated as replay and revokes the owning session. This is intentionally fail-closed: clients must serialize refresh attempts. The frontend uses a single-flight refresh promise so concurrent API 401 responses share one refresh operation.
- Refresh does not extend the 30-day absolute session expiry.

A client that loses the response to a successful refresh and retries the old refresh token will trigger replay detection and require a new login. This is the expected security trade-off for strict token reuse detection.

## Access-token validation and logout

Every protected request verifies the JWT and loads its AdminSession. The request is rejected when the session is missing, revoked, expired, associated with another admin, or its admin account is inactive. The current role is read from the database, so role changes take effect without waiting for access-token expiry.

Logout revokes the session identified by the current refresh token. All access JWTs carrying that session ID are then rejected on the next protected request.

## CSRF / Origin enforcement

Production auth cookies use SameSite=None because the browser frontend and API are hosted on different origins. For unsafe HTTP methods (POST, PUT, PATCH, DELETE), requests carrying the access or refresh cookie must also carry an exact allowlisted Origin.

The allowlist consists of configured FRONTEND_URL entries plus the explicit production, legacy Vercel, and local development origins in src/app.js. Requests authenticated with an explicit Bearer Authorization header are exempt from the cookie CSRF check. Safe methods and unauthenticated public writes are not blocked by this middleware.

CORS remains enabled separately. CORS controls browser response access; the Origin middleware rejects cookie-authenticated state changes and is not a substitute for authorization.

## Deployment and migration

The migration is:

prisma/migrations/20261204100000_add_admin_session_refresh_token_history/migration.sql

Before deploying the backend commit:

    npx prisma migrate deploy
    npx prisma generate

No production migration is run by merging this PR. Verify the target database and migration status before applying it. Existing AdminSession rows can still refresh after deployment; their first successful refresh records the old token hash and issues a session-bound access JWT. Existing access JWTs without sid are rejected, but the frontend refresh interceptor should transparently refresh them when a valid refresh cookie is present.

## Operational constraints

- Do not log raw access or refresh tokens.
- Keep frontend FRONTEND_URL aligned with the exact deployed browser origin.
- Do not disable the single-flight refresh behavior without replacing it with equivalent request serialization.
- A replay event currently revokes the session but does not yet create a dedicated security audit event or alert. That observability work remains separate.
- The 30-day session expiry is absolute, not sliding.
