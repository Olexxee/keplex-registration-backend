-- Phase 02: additive privacy, child-protection and governance schema.
-- No existing records are backfilled with consent or guardian assertions.

CREATE TYPE "LegalDocumentType" AS ENUM ('PRIVACY_NOTICE', 'STUDENT_TERMS', 'WEBSITE_TERMS', 'REFUND_POLICY', 'COPYRIGHT_POLICY', 'COOKIE_NOTICE', 'MEDIA_RELEASE', 'MARKETING_NOTICE', 'GUARDIAN_AUTHORIZATION');
CREATE TYPE "LegalDocumentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');
CREATE TYPE "RegistrationAgeBand" AS ENUM ('UNDER_13', 'AGE_13_TO_17', 'AGE_18_PLUS');
CREATE TYPE "AgeAssessmentActor" AS ENUM ('STUDENT', 'PARENT_OR_GUARDIAN');
CREATE TYPE "AgeAssessmentStatus" AS ENUM ('DECLARED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'NEEDS_REVIEW');
CREATE TYPE "GuardianRelationship" AS ENUM ('PARENT', 'LEGAL_GUARDIAN', 'OTHER_AUTHORIZED_CARER');
CREATE TYPE "GuardianVerificationStatus" AS ENUM ('NOT_STARTED', 'PENDING', 'VERIFIED', 'FAILED', 'EXPIRED');
CREATE TYPE "GuardianVerificationMethod" AS ENUM ('EMAIL_CHALLENGE', 'PHONE_CHALLENGE', 'MANUAL_REVIEW');
CREATE TYPE "ConsentPurpose" AS ENUM ('SERVICE_TERMS', 'PRIVACY_ACKNOWLEDGEMENT', 'GUARDIAN_AUTHORIZATION', 'MARKETING_EMAIL', 'TESTIMONIAL_PUBLICATION', 'IMAGE_VIDEO_PUBLICATION');
CREATE TYPE "ConsentEventType" AS ENUM ('GRANTED', 'WITHDRAWN');
CREATE TYPE "ConsentActorType" AS ENUM ('STUDENT', 'GUARDIAN', 'ADMIN');
CREATE TYPE "PrivacyRequestType" AS ENUM ('ACCESS', 'CORRECTION', 'ERASURE', 'RESTRICTION', 'OBJECTION', 'PORTABILITY', 'CONSENT_WITHDRAWAL', 'COMPLAINT');
CREATE TYPE "PrivacyRequesterType" AS ENUM ('STUDENT', 'GUARDIAN', 'FORMER_STUDENT', 'OTHER');
CREATE TYPE "PrivacyRequestStatus" AS ENUM ('RECEIVED', 'IDENTITY_CHECK', 'IN_REVIEW', 'AWAITING_INFORMATION', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'COMPLETED');
CREATE TYPE "RetentionAction" AS ENUM ('DELETE', 'ANONYMIZE', 'RESTRICT', 'REVIEW');
CREATE TYPE "RetentionTrigger" AS ENUM ('REGISTRATION_CLOSED', 'PAYMENT_SETTLED', 'CERTIFICATE_REVOKED', 'LAST_ACTIVITY', 'FIXED_DATE', 'MANUAL');
CREATE TYPE "RetentionExecutionOutcome" AS ENUM ('COMPLETED', 'SKIPPED_LEGAL_HOLD', 'FAILED', 'NEEDS_REVIEW');
CREATE TYPE "RetentionActorType" AS ENUM ('SYSTEM', 'ADMIN');
CREATE TYPE "AdminAuditOutcome" AS ENUM ('SUCCESS', 'DENIED', 'FAILED');

CREATE TABLE "LegalDocument" (
  "id" TEXT NOT NULL, "documentType" "LegalDocumentType" NOT NULL, "version" VARCHAR(40) NOT NULL,
  "title" VARCHAR(200) NOT NULL, "content" TEXT NOT NULL, "contentHash" VARCHAR(64) NOT NULL,
  "status" "LegalDocumentStatus" NOT NULL DEFAULT 'DRAFT', "effectiveAt" TIMESTAMP(3), "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LegalDocument_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LegalDocument_contentHash_length_check" CHECK (length("contentHash") = 64)
);
CREATE UNIQUE INDEX "LegalDocument_documentType_version_key" ON "LegalDocument"("documentType", "version");
CREATE INDEX "LegalDocument_documentType_status_effectiveAt_idx" ON "LegalDocument"("documentType", "status", "effectiveAt");

CREATE TABLE "RegistrationAgeAssessment" (
  "id" TEXT NOT NULL, "registrationId" TEXT NOT NULL, "ageBand" "RegistrationAgeBand" NOT NULL,
  "declaredBy" "AgeAssessmentActor" NOT NULL, "declaredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assessmentMethod" VARCHAR(80) NOT NULL, "assessmentVersion" VARCHAR(40) NOT NULL,
  "reviewStatus" "AgeAssessmentStatus" NOT NULL DEFAULT 'DECLARED', "reviewedAt" TIMESTAMP(3),
  "reviewedByAdminId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "RegistrationAgeAssessment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RegistrationAgeAssessment_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RegistrationAgeAssessment_registrationId_key" ON "RegistrationAgeAssessment"("registrationId");
CREATE INDEX "RegistrationAgeAssessment_ageBand_reviewStatus_idx" ON "RegistrationAgeAssessment"("ageBand", "reviewStatus");
CREATE INDEX "RegistrationAgeAssessment_reviewedByAdminId_reviewedAt_idx" ON "RegistrationAgeAssessment"("reviewedByAdminId", "reviewedAt");

CREATE TABLE "RegistrationGuardian" (
  "id" TEXT NOT NULL, "registrationId" TEXT NOT NULL, "fullName" VARCHAR(160) NOT NULL,
  "email" VARCHAR(254), "phone" VARCHAR(40), "relationship" "GuardianRelationship" NOT NULL,
  "verificationStatus" "GuardianVerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "verificationMethod" "GuardianVerificationMethod", "verificationRequestedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3), "verificationExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RegistrationGuardian_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RegistrationGuardian_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegistrationGuardian_contact_check" CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL)
);
CREATE INDEX "RegistrationGuardian_registrationId_verificationStatus_idx" ON "RegistrationGuardian"("registrationId", "verificationStatus");
CREATE INDEX "RegistrationGuardian_email_idx" ON "RegistrationGuardian"("email");
CREATE INDEX "RegistrationGuardian_phone_idx" ON "RegistrationGuardian"("phone");

CREATE TABLE "GuardianVerificationChallenge" (
  "id" TEXT NOT NULL, "guardianId" TEXT NOT NULL, "challengeTokenHash" TEXT NOT NULL, "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0, "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GuardianVerificationChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuardianVerificationChallenge_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "GuardianVerificationChallenge_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "RegistrationGuardian"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GuardianVerificationChallenge_challengeTokenHash_key" ON "GuardianVerificationChallenge"("challengeTokenHash");
CREATE INDEX "GuardianVerificationChallenge_guardianId_createdAt_idx" ON "GuardianVerificationChallenge"("guardianId", "createdAt");
CREATE INDEX "GuardianVerificationChallenge_expiresAt_consumedAt_idx" ON "GuardianVerificationChallenge"("expiresAt", "consumedAt");

CREATE TABLE "ConsentEvent" (
  "id" TEXT NOT NULL, "registrationId" TEXT NOT NULL, "legalDocumentId" TEXT NOT NULL, "guardianId" TEXT,
  "purpose" "ConsentPurpose" NOT NULL, "eventType" "ConsentEventType" NOT NULL, "actorType" "ConsentActorType" NOT NULL,
  "actorNameSnapshot" VARCHAR(160) NOT NULL, "actorEmailSnapshot" VARCHAR(254),
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "captureMethod" VARCHAR(80) NOT NULL,
  "source" VARCHAR(120) NOT NULL, "evidenceMetadata" JSONB, "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsentEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsentEvent_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ConsentEvent_legalDocumentId_fkey" FOREIGN KEY ("legalDocumentId") REFERENCES "LegalDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ConsentEvent_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "RegistrationGuardian"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsentEvent_idempotencyKey_key" ON "ConsentEvent"("idempotencyKey");
CREATE INDEX "ConsentEvent_registrationId_purpose_capturedAt_idx" ON "ConsentEvent"("registrationId", "purpose", "capturedAt");
CREATE INDEX "ConsentEvent_legalDocumentId_idx" ON "ConsentEvent"("legalDocumentId");
CREATE INDEX "ConsentEvent_guardianId_capturedAt_idx" ON "ConsentEvent"("guardianId", "capturedAt");

CREATE TABLE "PrivacyRequest" (
  "id" TEXT NOT NULL, "requestReference" VARCHAR(40) NOT NULL, "requestType" "PrivacyRequestType" NOT NULL,
  "requesterType" "PrivacyRequesterType" NOT NULL, "registrationId" TEXT,
  "requesterName" VARCHAR(160) NOT NULL, "requesterEmail" VARCHAR(254) NOT NULL,
  "status" "PrivacyRequestStatus" NOT NULL DEFAULT 'RECEIVED', "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueAt" TIMESTAMP(3), "resolvedAt" TIMESTAMP(3), "assignedAdminId" TEXT,
  "resolutionSummary" TEXT, "decisionReason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "PrivacyRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PrivacyRequest_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "Registration"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PrivacyRequest_assignedAdminId_fkey" FOREIGN KEY ("assignedAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PrivacyRequest_requestReference_key" ON "PrivacyRequest"("requestReference");
CREATE INDEX "PrivacyRequest_status_dueAt_idx" ON "PrivacyRequest"("status", "dueAt");
CREATE INDEX "PrivacyRequest_registrationId_receivedAt_idx" ON "PrivacyRequest"("registrationId", "receivedAt");
CREATE INDEX "PrivacyRequest_requesterEmail_receivedAt_idx" ON "PrivacyRequest"("requesterEmail", "receivedAt");
CREATE INDEX "PrivacyRequest_assignedAdminId_status_idx" ON "PrivacyRequest"("assignedAdminId", "status");

CREATE TABLE "RetentionPolicy" (
  "id" TEXT NOT NULL, "recordType" VARCHAR(100) NOT NULL, "purpose" VARCHAR(120) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1, "retentionPeriodDays" INTEGER, "action" "RetentionAction" NOT NULL,
  "trigger" "RetentionTrigger" NOT NULL, "legalBasisNote" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT false,
  "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "RetentionPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RetentionPolicy_version_check" CHECK ("version" > 0),
  CONSTRAINT "RetentionPolicy_period_check" CHECK ("retentionPeriodDays" IS NULL OR "retentionPeriodDays" > 0)
);
CREATE UNIQUE INDEX "RetentionPolicy_recordType_purpose_version_key" ON "RetentionPolicy"("recordType", "purpose", "version");
CREATE INDEX "RetentionPolicy_active_effectiveAt_idx" ON "RetentionPolicy"("active", "effectiveAt");
CREATE INDEX "RetentionPolicy_recordType_purpose_active_idx" ON "RetentionPolicy"("recordType", "purpose", "active");

CREATE TABLE "RetentionExecution" (
  "id" TEXT NOT NULL, "policyId" TEXT NOT NULL, "recordType" VARCHAR(100) NOT NULL, "recordId" VARCHAR(191) NOT NULL,
  "actionAttempted" "RetentionAction" NOT NULL, "outcome" "RetentionExecutionOutcome" NOT NULL,
  "reason" TEXT, "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actorType" "RetentionActorType" NOT NULL DEFAULT 'SYSTEM', "actorAdminId" TEXT, "resultMetadata" JSONB,
  CONSTRAINT "RetentionExecution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RetentionExecution_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "RetentionPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RetentionExecution_actorAdminId_fkey" FOREIGN KEY ("actorAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "RetentionExecution_policyId_executedAt_idx" ON "RetentionExecution"("policyId", "executedAt");
CREATE INDEX "RetentionExecution_recordType_recordId_executedAt_idx" ON "RetentionExecution"("recordType", "recordId", "executedAt");
CREATE INDEX "RetentionExecution_outcome_executedAt_idx" ON "RetentionExecution"("outcome", "executedAt");
CREATE INDEX "RetentionExecution_actorAdminId_executedAt_idx" ON "RetentionExecution"("actorAdminId", "executedAt");

CREATE TABLE "AdminAuditEvent" (
  "id" TEXT NOT NULL, "actorAdminId" TEXT, "actorNameSnapshot" VARCHAR(160), "actorRoleSnapshot" VARCHAR(40),
  "action" VARCHAR(120) NOT NULL, "targetType" VARCHAR(100) NOT NULL, "targetId" VARCHAR(191) NOT NULL,
  "outcome" "AdminAuditOutcome" NOT NULL, "reason" TEXT, "requestId" VARCHAR(120), "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminAuditEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AdminAuditEvent_actorAdminId_fkey" FOREIGN KEY ("actorAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AdminAuditEvent_actorAdminId_createdAt_idx" ON "AdminAuditEvent"("actorAdminId", "createdAt");
CREATE INDEX "AdminAuditEvent_targetType_targetId_createdAt_idx" ON "AdminAuditEvent"("targetType", "targetId", "createdAt");
CREATE INDEX "AdminAuditEvent_action_createdAt_idx" ON "AdminAuditEvent"("action", "createdAt");
CREATE INDEX "AdminAuditEvent_outcome_createdAt_idx" ON "AdminAuditEvent"("outcome", "createdAt");
CREATE INDEX "AdminAuditEvent_requestId_idx" ON "AdminAuditEvent"("requestId");

-- Consent and admin audit evidence are append-only at the database boundary.
CREATE FUNCTION "reject_governance_evidence_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Governance evidence records are append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ConsentEvent_append_only" BEFORE UPDATE OR DELETE ON "ConsentEvent"
FOR EACH ROW EXECUTE FUNCTION "reject_governance_evidence_mutation"();
CREATE TRIGGER "AdminAuditEvent_append_only" BEFORE UPDATE OR DELETE ON "AdminAuditEvent"
FOR EACH ROW EXECUTE FUNCTION "reject_governance_evidence_mutation"();

-- Published legal-document identity and content cannot be rewritten; published rows may be retired.
CREATE FUNCTION "protect_published_legal_document"() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'RETIRED' AND NEW."status" <> 'RETIRED' THEN
    RAISE EXCEPTION 'Retired legal documents cannot be reactivated';
  END IF;
  IF OLD."status" = 'PUBLISHED' AND NEW."status" NOT IN ('PUBLISHED', 'RETIRED') THEN
    RAISE EXCEPTION 'Published legal documents may only be retired';
  END IF;
  IF OLD."status" <> 'DRAFT' AND (
    NEW."documentType" IS DISTINCT FROM OLD."documentType" OR NEW."version" IS DISTINCT FROM OLD."version" OR
    NEW."title" IS DISTINCT FROM OLD."title" OR NEW."content" IS DISTINCT FROM OLD."content" OR
    NEW."contentHash" IS DISTINCT FROM OLD."contentHash" OR NEW."effectiveAt" IS DISTINCT FROM OLD."effectiveAt" OR
    NEW."publishedAt" IS DISTINCT FROM OLD."publishedAt"
  ) THEN
    RAISE EXCEPTION 'Published legal-document content and identity are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "LegalDocument_published_immutable" BEFORE UPDATE ON "LegalDocument"
FOR EACH ROW EXECUTE FUNCTION "protect_published_legal_document"();
