-- Phase 06: approved retention policies, legal holds and dry-run execution evidence.
CREATE TYPE "RetentionHoldStatus" AS ENUM ('ACTIVE', 'RELEASED');

ALTER TABLE "RetentionPolicy"
  ADD COLUMN "createdByAdminId" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedByAdminId" TEXT,
  ADD COLUMN "approvalReference" VARCHAR(120);

ALTER TABLE "RetentionPolicy"
  ADD CONSTRAINT "RetentionPolicy_approval_consistency_check"
    CHECK (
      ("approvedAt" IS NULL AND "approvedByAdminId" IS NULL AND "approvalReference" IS NULL)
      OR
      ("approvedAt" IS NOT NULL AND "approvedByAdminId" IS NOT NULL AND "approvalReference" IS NOT NULL
        AND "createdByAdminId" IS NOT NULL AND "approvedByAdminId" <> "createdByAdminId")
    ),
  ADD CONSTRAINT "RetentionPolicy_approval_reference_check"
    CHECK ("approvalReference" IS NULL OR length(trim("approvalReference")) > 0);

ALTER TABLE "RetentionPolicy"
  ADD CONSTRAINT "RetentionPolicy_createdByAdminId_fkey"
  FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "RetentionPolicy_createdByAdminId_idx"
  ON "RetentionPolicy"("createdByAdminId");

ALTER TABLE "RetentionPolicy"
  ADD CONSTRAINT "RetentionPolicy_approvedByAdminId_fkey"
  FOREIGN KEY ("approvedByAdminId") REFERENCES "AdminUser"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "RetentionPolicy_approvedByAdminId_idx"
  ON "RetentionPolicy"("approvedByAdminId");

ALTER TABLE "RetentionExecution"
  ADD COLUMN "dryRun" BOOLEAN NOT NULL DEFAULT true,
  ADD CONSTRAINT "RetentionExecution_dryRun_only_check" CHECK ("dryRun" = true);

-- Immutable execution evidence cannot use ON DELETE SET NULL for its actor relation.
ALTER TABLE "RetentionExecution"
  DROP CONSTRAINT "RetentionExecution_actorAdminId_fkey",
  ADD CONSTRAINT "RetentionExecution_actorAdminId_fkey"
    FOREIGN KEY ("actorAdminId") REFERENCES "AdminUser"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RetentionHold" (
  "id" TEXT NOT NULL,
  "recordType" VARCHAR(100) NOT NULL,
  "recordId" VARCHAR(191) NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "RetentionHoldStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdByAdminId" TEXT NOT NULL,
  "releasedByAdminId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "releaseReason" TEXT,
  CONSTRAINT "RetentionHold_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RetentionHold_reason_length_check" CHECK (length(trim("reason")) >= 10),
  CONSTRAINT "RetentionHold_release_consistency_check" CHECK (
    ("status" = 'ACTIVE' AND "releasedAt" IS NULL AND "releasedByAdminId" IS NULL)
    OR
    ("status" = 'RELEASED' AND "releasedAt" IS NOT NULL AND "releasedByAdminId" IS NOT NULL AND "releaseReason" IS NOT NULL AND length(trim("releaseReason")) >= 10)
  ),
  CONSTRAINT "RetentionHold_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RetentionHold_releasedByAdminId_fkey" FOREIGN KEY ("releasedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "RetentionHold_recordType_recordId_status_idx" ON "RetentionHold"("recordType", "recordId", "status");
CREATE INDEX "RetentionHold_status_expiresAt_idx" ON "RetentionHold"("status", "expiresAt");
CREATE INDEX "RetentionHold_createdByAdminId_createdAt_idx" ON "RetentionHold"("createdByAdminId", "createdAt");
CREATE INDEX "RetentionHold_releasedByAdminId_releasedAt_idx" ON "RetentionHold"("releasedByAdminId", "releasedAt");

-- Retention execution records are immutable evidence; every execution in this phase is explicitly dry-run only.
CREATE FUNCTION "reject_retention_execution_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Retention execution evidence is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RetentionExecution_append_only" BEFORE UPDATE OR DELETE ON "RetentionExecution"
FOR EACH ROW EXECUTE FUNCTION "reject_retention_execution_mutation"();

CREATE FUNCTION "protect_retention_hold"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Retention holds cannot be deleted';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'ACTIVE' THEN
      RAISE EXCEPTION 'Retention holds must be created active and released through an audited update';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" = 'RELEASED' THEN
    RAISE EXCEPTION 'Released retention holds are immutable';
  END IF;
  IF NEW."recordType" IS DISTINCT FROM OLD."recordType"
    OR NEW."recordId" IS DISTINCT FROM OLD."recordId"
    OR NEW."reason" IS DISTINCT FROM OLD."reason"
    OR NEW."createdByAdminId" IS DISTINCT FROM OLD."createdByAdminId"
    OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
    OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
  THEN
    RAISE EXCEPTION 'Retention hold identity and creation evidence are immutable';
  END IF;
  IF NEW."status" = 'ACTIVE' AND (
    NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt" OR
    NEW."releasedAt" IS DISTINCT FROM OLD."releasedAt" OR
    NEW."releasedByAdminId" IS DISTINCT FROM OLD."releasedByAdminId" OR
    NEW."releaseReason" IS DISTINCT FROM OLD."releaseReason"
  ) THEN
    RAISE EXCEPTION 'Active retention hold details cannot be changed; create a new hold instead';
  END IF;
  IF NEW."status" = 'RELEASED' AND (
    NEW."releasedAt" IS NULL OR NEW."releasedByAdminId" IS NULL OR
    NEW."releaseReason" IS NULL OR length(trim(NEW."releaseReason")) < 10
  ) THEN
    RAISE EXCEPTION 'Releasing a retention hold requires actor, timestamp and reason';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RetentionHold_protected" BEFORE INSERT OR UPDATE OR DELETE ON "RetentionHold"
FOR EACH ROW EXECUTE FUNCTION "protect_retention_hold"();

CREATE FUNCTION "protect_active_retention_policy"() RETURNS trigger AS $$
BEGIN
  IF NEW."active" = true AND (
    NEW."approvedAt" IS NULL OR NEW."approvedByAdminId" IS NULL OR
    NEW."approvalReference" IS NULL OR NEW."retentionPeriodDays" IS NULL OR
    NEW."retentionPeriodDays" <= 0
  ) THEN
    RAISE EXCEPTION 'Retention policy activation requires documented approval and a positive retention period';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."approvedAt" IS NOT NULL AND (
    NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt" OR
    NEW."approvedByAdminId" IS DISTINCT FROM OLD."approvedByAdminId" OR
    NEW."approvalReference" IS DISTINCT FROM OLD."approvalReference" OR
    NEW."recordType" IS DISTINCT FROM OLD."recordType" OR
    NEW."purpose" IS DISTINCT FROM OLD."purpose" OR
    NEW."version" IS DISTINCT FROM OLD."version" OR
    NEW."retentionPeriodDays" IS DISTINCT FROM OLD."retentionPeriodDays" OR
    NEW."action" IS DISTINCT FROM OLD."action" OR
    NEW."trigger" IS DISTINCT FROM OLD."trigger" OR
    NEW."legalBasisNote" IS DISTINCT FROM OLD."legalBasisNote" OR
    NEW."effectiveAt" IS DISTINCT FROM OLD."effectiveAt"
  ) THEN
    RAISE EXCEPTION 'Approved retention policy terms and approval evidence are immutable; create a new version';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."active" = true AND (
    NEW."recordType" IS DISTINCT FROM OLD."recordType" OR
    NEW."purpose" IS DISTINCT FROM OLD."purpose" OR
    NEW."retentionPeriodDays" IS DISTINCT FROM OLD."retentionPeriodDays" OR
    NEW."action" IS DISTINCT FROM OLD."action" OR
    NEW."trigger" IS DISTINCT FROM OLD."trigger" OR
    NEW."legalBasisNote" IS DISTINCT FROM OLD."legalBasisNote" OR
    NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt" OR
    NEW."approvedByAdminId" IS DISTINCT FROM OLD."approvedByAdminId" OR
    NEW."approvalReference" IS DISTINCT FROM OLD."approvalReference"
  ) THEN
    RAISE EXCEPTION 'Deactivate an active retention policy before changing its terms';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RetentionPolicy_approval_guard" BEFORE INSERT OR UPDATE ON "RetentionPolicy"
FOR EACH ROW EXECUTE FUNCTION "protect_active_retention_policy"();
