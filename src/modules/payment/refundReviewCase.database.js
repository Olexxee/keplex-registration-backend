import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as reviewService from "./refundReviewCase.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("refund review cases are idempotent, assigned, resolved and append-only", async () => {
  const suffix = crypto.randomUUID();
  const webhookEvent = await prisma.paystackWebhookEvent.create({
    data: {
      payloadHash: crypto.createHash("sha256").update(suffix).digest("hex"),
      eventType: "refund.processed",
      transactionReference: `KPX-REFUND-REVIEW-${suffix}`,
      refundReference: `refund-${suffix}`,
      processingError: "Provider amount mismatch",
    },
  });
  const admin = await prisma.adminUser.create({
    data: {
      name: "Refund Review Test Admin",
      email: `refund-review-${suffix}@example.invalid`,
      passwordHash: "integration-test-not-a-real-password-hash",
      role: "ADMIN",
      active: true,
    },
  });

  const caseInput = {
    sourceWebhookEventId: webhookEvent.id,
    reasonCode: "PROVIDER_DATA_MISMATCH",
    summary: "Provider refund data did not match the original payment",
    details: { eventType: webhookEvent.eventType, refundReference: webhookEvent.refundReference },
  };
  const first = await reviewService.openSystemRefundReviewCase(caseInput);
  const duplicate = await reviewService.openSystemRefundReviewCase(caseInput);

  assert.equal(first.id, duplicate.id);
  assert.equal(await prisma.refundReviewCase.count({ where: { sourceWebhookEventId: webhookEvent.id } }), 1);
  assert.equal(await prisma.refundReviewCaseEvent.count({ where: { caseId: first.id } }), 1);

  const inReview = await reviewService.updateAdminRefundReviewCase(first.id, {
    status: "IN_REVIEW",
    assignedAdminId: admin.id,
    reason: "Taking ownership for reconciliation",
  }, { id: admin.id, role: "ADMIN" });
  assert.equal(inReview.status, "IN_REVIEW");
  assert.equal(inReview.assignedAdminId, admin.id);

  const resolved = await reviewService.updateAdminRefundReviewCase(first.id, {
    status: "RESOLVED",
    resolution: "Provider data was checked and the discrepancy was documented",
    reason: "Manual review completed",
  }, { id: admin.id, role: "ADMIN" });
  assert.equal(resolved.status, "RESOLVED");
  assert.equal(resolved.resolvedByAdminId, admin.id);
  assert.ok(resolved.resolvedAt);
  assert.equal(await prisma.refundReviewCaseEvent.count({ where: { caseId: first.id } }), 3);
  assert.equal(await prisma.adminAuditEvent.count({ where: { targetType: "RefundReviewCase", targetId: first.id } }), 2);

  const event = await prisma.refundReviewCaseEvent.findFirst({ where: { caseId: first.id } });
  await assert.rejects(
    prisma.refundReviewCaseEvent.update({ where: { id: event.id }, data: { reason: "tampered" } }),
    /append-only/i,
  );
  await assert.rejects(
    prisma.refundReviewCaseEvent.delete({ where: { id: event.id } }),
    /append-only/i,
  );
});

test("refund review case workflow rejects resolution without a resolution note", async () => {
  const suffix = crypto.randomUUID();
  const webhookEvent = await prisma.paystackWebhookEvent.create({
    data: {
      payloadHash: crypto.createHash("sha256").update(`second-${suffix}`).digest("hex"),
      eventType: "refund.failed",
    },
  });
  const reviewCase = await reviewService.openSystemRefundReviewCase({
    sourceWebhookEventId: webhookEvent.id,
    reasonCode: "REFUND_RECONCILIATION_FAILED",
    summary: "Refund event requires operator review",
  });

  await assert.rejects(
    reviewService.updateAdminRefundReviewCase(reviewCase.id, {
      status: "RESOLVED",
      reason: "Attempting invalid resolution",
    }, { id: "missing-admin", role: "ADMIN" }),
    /resolution note is required/i,
  );
});
