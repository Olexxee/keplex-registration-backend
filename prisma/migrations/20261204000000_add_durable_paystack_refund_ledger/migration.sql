CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSING', 'NEEDS_ATTENTION', 'FAILED', 'PROCESSED');

CREATE TABLE "PaymentRefund" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "providerRefundId" TEXT,
    "reference" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "deductedAmount" DECIMAL(12,2),
    "fullyDeducted" BOOLEAN,
    "refundedAt" TIMESTAMP(3),
    "expectedAt" TIMESTAMP(3),
    "providerSnapshot" JSONB,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRefund_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "PaymentRefund_deductedAmount_nonnegative_check" CHECK ("deductedAmount" IS NULL OR "deductedAmount" >= 0)
);

CREATE TABLE "PaystackWebhookEvent" (
    "id" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "transactionReference" TEXT,
    "refundReference" TEXT,
    "refundStatus" "RefundStatus",
    "amount" DECIMAL(12,2),
    "currency" TEXT,
    "domain" TEXT,
    "paymentId" TEXT,
    "refundId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "processingError" TEXT,
    CONSTRAINT "PaystackWebhookEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaystackWebhookEvent_amount_nonnegative_check" CHECK ("amount" IS NULL OR "amount" >= 0)
);

CREATE UNIQUE INDEX "PaymentRefund_providerRefundId_key" ON "PaymentRefund"("providerRefundId");
CREATE UNIQUE INDEX "PaymentRefund_reference_key" ON "PaymentRefund"("reference");
CREATE INDEX "PaymentRefund_paymentId_createdAt_idx" ON "PaymentRefund"("paymentId", "createdAt");
CREATE INDEX "PaymentRefund_paymentId_status_idx" ON "PaymentRefund"("paymentId", "status");

CREATE UNIQUE INDEX "PaystackWebhookEvent_payloadHash_key" ON "PaystackWebhookEvent"("payloadHash");
CREATE INDEX "PaystackWebhookEvent_eventType_receivedAt_idx" ON "PaystackWebhookEvent"("eventType", "receivedAt");
CREATE INDEX "PaystackWebhookEvent_transactionReference_receivedAt_idx" ON "PaystackWebhookEvent"("transactionReference", "receivedAt");
CREATE INDEX "PaystackWebhookEvent_refundReference_idx" ON "PaystackWebhookEvent"("refundReference");
CREATE INDEX "PaystackWebhookEvent_processedAt_receivedAt_idx" ON "PaystackWebhookEvent"("processedAt", "receivedAt");

ALTER TABLE "PaymentRefund"
  ADD CONSTRAINT "PaymentRefund_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaystackWebhookEvent"
  ADD CONSTRAINT "PaystackWebhookEvent_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaystackWebhookEvent"
  ADD CONSTRAINT "PaystackWebhookEvent_refundId_fkey"
  FOREIGN KEY ("refundId") REFERENCES "PaymentRefund"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
