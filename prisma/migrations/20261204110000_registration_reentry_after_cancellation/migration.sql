-- Preserve historical registrations while enforcing one active registration
-- per programme/email. Cancelled and legacy-expired rows remain auditable.
DROP INDEX IF EXISTS "Registration_trainingProgramId_email_key";

-- Support lookups across both active and closed historical attempts.
CREATE INDEX "Registration_trainingProgramId_email_idx"
ON "Registration" ("trainingProgramId", "email");

CREATE UNIQUE INDEX "Registration_active_program_email_key"
ON "Registration" ("trainingProgramId", "email")
WHERE "status" IN ('PENDING', 'PAID');
