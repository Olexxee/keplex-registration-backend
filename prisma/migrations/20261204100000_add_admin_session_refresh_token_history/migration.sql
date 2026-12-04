-- Persist consumed refresh-token hashes so reuse of a rotated token can revoke its session.

CREATE TABLE "AdminSessionRefreshToken" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "consumedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSessionRefreshToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminSessionRefreshToken_tokenHash_key"
ON "AdminSessionRefreshToken"("tokenHash");

CREATE INDEX "AdminSessionRefreshToken_sessionId_consumedAt_idx"
ON "AdminSessionRefreshToken"("sessionId", "consumedAt");

ALTER TABLE "AdminSessionRefreshToken"
ADD CONSTRAINT "AdminSessionRefreshToken_sessionId_fkey"
FOREIGN KEY ("sessionId") REFERENCES "AdminSession"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
