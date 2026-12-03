-- Phase 05: support privacy request intake and manual identity verification.
ALTER TABLE "PrivacyRequest"
  ADD COLUMN "details" TEXT,
  ADD COLUMN "identityVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "identityVerificationMethod" VARCHAR(80),
  ADD COLUMN "identityVerificationNote" TEXT;

ALTER TABLE "PrivacyRequest"
  ADD CONSTRAINT "PrivacyRequest_details_length_check"
    CHECK ("details" IS NULL OR length("details") <= 5000),
  ADD CONSTRAINT "PrivacyRequest_identityVerificationNote_length_check"
    CHECK ("identityVerificationNote" IS NULL OR length("identityVerificationNote") <= 2000);

CREATE INDEX "PrivacyRequest_identityVerifiedAt_idx"
  ON "PrivacyRequest"("identityVerifiedAt");
