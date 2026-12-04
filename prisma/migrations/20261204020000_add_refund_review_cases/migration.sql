CREATE TYPE "RefundReviewCaseStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');

CREATE TABLE "RefundReviewCase" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "refundId" TEXT,
    "sourceWebhookEventId" TEXT,
    "reasonCode" VARCHAR(80) NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "details" JSONB,
    "status" "RefundReviewCaseStatus" NOT NULL DEFAULT 'OPEN',
    "assignedAdminId" TEXT,
    "resolution" TEXT,
    "resolvedByAdminId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RefundReviewCase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RefundReviewCaseEvent" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "actorAdminId" TEXT,
    "actorNameSnapshot" VARCHAR(160),
    "actorRoleSnapshot" VARCHAR(40),
    "eventType" VARCHAR(80) NOT NULL,
    "dedupeKey" VARCHAR(160),
    "previousStatus" "RefundReviewCaseStatus",
    "newStatus" "RefundReviewCaseStatus",
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundReviewCaseEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RefundReviewCase_sourceWebhookEventId_key" ON "RefundReviewCase"("sourceWebhookEventId");
CREATE INDEX "RefundReviewCase_status_createdAt_idx" ON "RefundReviewCase"("status", "createdAt");
CREATE INDEX "RefundReviewCase_paymentId_status_idx" ON "RefundReviewCase"("paymentId", "status");
CREATE INDEX "RefundReviewCase_refundId_idx" ON "RefundReviewCase"("refundId");
CREATE INDEX "RefundReviewCase_assignedAdminId_status_idx" ON "RefundReviewCase"("assignedAdminId", "status");
CREATE INDEX "RefundReviewCaseEvent_caseId_createdAt_idx" ON "RefundReviewCaseEvent"("caseId", "createdAt");
CREATE INDEX "RefundReviewCaseEvent_actorAdminId_createdAt_idx" ON "RefundReviewCaseEvent"("actorAdminId", "createdAt");

ALTER TABLE "RefundReviewCase"
  ADD CONSTRAINT "RefundReviewCase_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCase"
  ADD CONSTRAINT "RefundReviewCase_refundId_fkey"
  FOREIGN KEY ("refundId") REFERENCES "PaymentRefund"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCase"
  ADD CONSTRAINT "RefundReviewCase_sourceWebhookEventId_fkey"
  FOREIGN KEY ("sourceWebhookEventId") REFERENCES "PaystackWebhookEvent"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCase"
  ADD CONSTRAINT "RefundReviewCase_assignedAdminId_fkey"
  FOREIGN KEY ("assignedAdminId") REFERENCES "AdminUser"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCase"
  ADD CONSTRAINT "RefundReviewCase_resolvedByAdminId_fkey"
  FOREIGN KEY ("resolvedByAdminId") REFERENCES "AdminUser"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCaseEvent"
  ADD CONSTRAINT "RefundReviewCaseEvent_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "RefundReviewCase"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundReviewCaseEvent"
  ADD CONSTRAINT "RefundReviewCaseEvent_actorAdminId_fkey"
  FOREIGN KEY ("actorAdminId") REFERENCES "AdminUser"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION reject_refund_review_case_event_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Refund review case events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RefundReviewCaseEvent_no_update"
BEFORE UPDATE ON "RefundReviewCaseEvent"
FOR EACH ROW EXECUTE FUNCTION reject_refund_review_case_event_mutation();

CREATE TRIGGER "RefundReviewCaseEvent_no_delete"
BEFORE DELETE ON "RefundReviewCaseEvent"
FOR EACH ROW EXECUTE FUNCTION reject_refund_review_case_event_mutation();

CREATE UNIQUE INDEX "RefundReviewCaseEvent_dedupeKey_key" ON "RefundReviewCaseEvent"("dedupeKey");
