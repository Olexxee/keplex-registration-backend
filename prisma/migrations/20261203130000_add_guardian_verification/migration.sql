-- Phase 03A: enforce one designated guardian per registration and add verification email type.
-- The guardian table is newly introduced by Phase 02; no legitimate production rows should exist before that migration is deployed.
CREATE UNIQUE INDEX "RegistrationGuardian_registrationId_key" ON "RegistrationGuardian"("registrationId");
ALTER TYPE "EmailOutboxType" ADD VALUE 'GUARDIAN_VERIFICATION';
