import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as reviewService from "./refundReviewCase.service.js";
import * as paymentService from "./payment.service.js";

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

  await prisma.adminUser.update({ where: { id: admin.id }, data: { active: false } });
  const resolver = await prisma.adminUser.create({
    data: {
      name: "Refund Review Resolver",
      email: `refund-review-resolver-${suffix}@example.invalid`,
      passwordHash: "integration-test-not-a-real-password-hash",
      role: "SUPER_ADMIN",
      active: true,
    },
  });
  const resolved = await reviewService.updateAdminRefundReviewCase(first.id, {
    status: "RESOLVED",
    resolution: "Provider data was checked and the discrepancy was documented",
    reason: "Manual review completed",
  }, { id: resolver.id, role: "SUPER_ADMIN" });
  assert.equal(resolved.status, "RESOLVED");
  assert.equal(resolved.resolvedByAdminId, resolver.id);
  assert.equal(resolved.assignedAdminId, admin.id);
  assert.equal(resolved.assignedAdmin.active, false);
  assert.ok(resolved.resolvedAt);
  assert.equal(await prisma.refundReviewCaseEvent.count({ where: { caseId: first.id } }), 3);
  assert.equal(await prisma.adminAuditEvent.count({ where: { targetType: "RefundReviewCase", targetId: first.id } }), 2);
  await assert.rejects(
    reviewService.updateAdminRefundReviewCase(first.id, {
      assignedAdminId: null,
      reason: "Attempting to modify a terminal case",
    }, { id: resolver.id, role: "SUPER_ADMIN" }),
    /resolved or dismissed refund review cases are immutable/i,
  );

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
  const admin = await prisma.adminUser.create({
    data: {
      name: "Refund Resolution Test Admin",
      email: `refund-resolution-${suffix}@example.invalid`,
      passwordHash: "integration-test-not-a-real-password-hash",
      role: "ADMIN",
      active: true,
    },
  });
  await reviewService.updateAdminRefundReviewCase(reviewCase.id, {
    status: "IN_REVIEW",
    assignedAdminId: admin.id,
    reason: "Taking ownership before resolution",
  }, { id: admin.id, role: "ADMIN" });

  await assert.rejects(
    reviewService.updateAdminRefundReviewCase(reviewCase.id, {
      status: "RESOLVED",
      reason: "Attempting invalid resolution",
    }, { id: admin.id, role: "ADMIN" }),
    /resolution note is required/i,
  );
});


test("refund webhook without transaction reference opens a durable review case", async () => {
  const suffix = crypto.randomUUID();
  const payloadHash = crypto.createHash("sha256").update(`missing-transaction-${suffix}`).digest("hex");
  const result = await paymentService.processPaystackRefundWebhook({
    eventType: "refund.pending",
    data: { refund_reference: `refund-${suffix}`, amount: 5000, currency: "NGN" },
    payloadHash,
  });

  assert.equal(result.reviewRequired, true);
  const event = await prisma.paystackWebhookEvent.findUnique({ where: { payloadHash } });
  assert.ok(event);
  assert.ok(event.processedAt);
  assert.match(event.processingError, /missing transaction_reference/i);

  const reviewCase = await prisma.refundReviewCase.findUnique({
    where: { sourceWebhookEventId: event.id },
  });
  assert.ok(reviewCase);
  assert.equal(reviewCase.reasonCode, "MISSING_TRANSACTION_REFERENCE");
  assert.equal(reviewCase.status, "OPEN");
});


test("active refund review assignee directory excludes inactive admins and exposes minimal fields", async () => {
  const suffix = crypto.randomUUID();
  const active = await prisma.adminUser.create({
    data: {
      name: "Active Assignee",
      email: `active-assignee-${suffix}@example.invalid`,
      passwordHash: "integration-test-not-a-real-password-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const inactive = await prisma.adminUser.create({
    data: {
      name: "Inactive Assignee",
      email: `inactive-assignee-${suffix}@example.invalid`,
      passwordHash: "integration-test-not-a-real-password-hash",
      role: "ADMIN",
      active: false,
    },
  });

  const assignees = await reviewService.listActiveRefundReviewAssignees();
  assert.ok(assignees.some((item) => item.id === active.id));
  assert.ok(!assignees.some((item) => item.id === inactive.id));
  assert.deepEqual(Object.keys(assignees.find((item) => item.id === active.id)).sort(), ["id", "name", "role"]);
});
