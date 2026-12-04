-- Persist every refresh-token hash so a previously consumed token can be
-- identified as replayed even after multiple subsequent rotations.
CREATE TABLE "AdminRefreshToken" (
    "id" TEXT NOT NULL,
    "adminSessionId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminRefreshToken_pkey" PRIMARY KEY ("id")
);

-- Preserve existing live sessions by seeding their currently active token hash.
INSERT INTO "AdminRefreshToken" ("id", "adminSessionId", "tokenHash", "usedAt", "createdAt")
SELECT gen_random_uuid()::text, "id", "refreshTokenHash", NULL, "createdAt"
FROM "AdminSession";

CREATE UNIQUE INDEX "AdminRefreshToken_tokenHash_key"
ON "AdminRefreshToken"("tokenHash");

CREATE INDEX "AdminRefreshToken_adminSessionId_createdAt_idx"
ON "AdminRefreshToken"("adminSessionId", "createdAt");

CREATE INDEX "AdminRefreshToken_usedAt_idx"
ON "AdminRefreshToken"("usedAt");

ALTER TABLE "AdminRefreshToken"
ADD CONSTRAINT "AdminRefreshToken_adminSessionId_fkey"
FOREIGN KEY ("adminSessionId") REFERENCES "AdminSession"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
