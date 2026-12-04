import { BadRequestError, ConflictError, NotFoundError } from "../../classes/errorClasses.js";
import { prisma } from "../../config/prisma.js";
import * as db from "./refundReviewCase.db.js";

const allowedTransitions = {
  OPEN: ["IN_REVIEW", "DISMISSED"],
  IN_REVIEW: ["OPEN", "RESOLVED", "DISMISSED"],
  RESOLVED: [],
  DISMISSED: [],
};

const actorSnapshot = async (actor, tx) => tx.adminUser.findUnique({
  where: { id: actor.id },
  select: { name: true, role: true },
});

export const openSystemRefundReviewCase = async ({
  sourceWebhookEventId,
  paymentId = null,
  refundId = null,
  reasonCode,
  summary,
  details = null,
}, transaction = null) => {
  if (!sourceWebhookEventId) {
    throw new BadRequestError("A source webhook event is required for an automated refund review case");
  }

  const persist = async (tx) => {
    const existing = await db.findRefundReviewCaseBySourceEvent(sourceWebhookEventId, tx);
    const reviewCase = await db.upsertRefundReviewCaseBySourceEvent(sourceWebhookEventId, {
      sourceWebhookEventId,
      paymentId,
      refundId,
      reasonCode,
      summary,
      details,
      status: "OPEN",
    }, tx);

    if (!existing) {
      await db.createRefundReviewCaseEventIfMissing({
        caseId: reviewCase.id,
        eventType: "CASE_OPENED",
        newStatus: "OPEN",
        reason: summary,
        metadata: { reasonCode },
        dedupeKey: `refund-review-opened:${sourceWebhookEventId}`,
      }, tx);
    }

    return reviewCase;
  };

  return transaction ? persist(transaction) : prisma.$transaction(persist);
};

export const listAdminRefundReviewCases = async ({
  status,
  reasonCode,
  paymentId,
  assignedAdminId,
  page,
  limit,
}) => {
  const where = {
    ...(status ? { status } : {}),
    ...(reasonCode ? { reasonCode } : {}),
    ...(paymentId ? { paymentId } : {}),
    ...(assignedAdminId ? { assignedAdminId } : {}),
  };
  const [cases, total] = await Promise.all([
    db.listRefundReviewCases({ where, skip: (page - 1) * limit, take: limit }),
    db.countRefundReviewCases(where),
  ]);
  return {
    cases,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const listActiveRefundReviewAssignees = async () => db.listActiveRefundReviewAssignees();

export const getAdminRefundReviewCase = async (id) => {
  const reviewCase = await db.findRefundReviewCaseById(id);
  if (!reviewCase) throw new NotFoundError("Refund review case not found");
  return reviewCase;
};

export const updateAdminRefundReviewCase = async (id, data, actor) => prisma.$transaction(async (tx) => {
  await db.lockRefundReviewCase(id, tx);
  const existing = await db.findRefundReviewCaseById(id, tx);
  if (!existing) throw new NotFoundError("Refund review case not found");

  if (["RESOLVED", "DISMISSED"].includes(existing.status)) {
    throw new ConflictError("Resolved or dismissed refund review cases are immutable");
  }

  const nextStatus = data.status ?? existing.status;
  if (nextStatus !== existing.status && !allowedTransitions[existing.status].includes(nextStatus)) {
    throw new ConflictError(`Refund review case cannot move from ${existing.status} to ${nextStatus}`);
  }

  const assignedAdminId = data.assignedAdminId !== undefined
    ? data.assignedAdminId
    : existing.assignedAdminId;
  const assignmentChanged = data.assignedAdminId !== undefined
    && data.assignedAdminId !== existing.assignedAdminId;
  const assignee = assignedAdminId
    ? await tx.adminUser.findUnique({
      where: { id: assignedAdminId },
      select: { id: true, active: true },
    })
    : null;

  // An unchanged inactive assignee must not block closing an existing case.
  // New assignments and cases remaining IN_REVIEW always require an active admin.
  if (assignmentChanged && assignedAdminId && !assignee?.active) {
    throw new BadRequestError("The selected admin assignee is not active");
  }
  if (nextStatus === "IN_REVIEW" && (!assignedAdminId || !assignee?.active)) {
    throw new BadRequestError("Assign an active admin before keeping a case in review");
  }

  if (["RESOLVED", "DISMISSED"].includes(nextStatus) && !(data.resolution ?? existing.resolution)) {
    throw new BadRequestError("A resolution note is required to resolve or dismiss a refund review case");
  }
  const updated = await db.updateRefundReviewCase(id, {
    ...(data.status ? { status: data.status } : {}),
    ...(data.assignedAdminId !== undefined ? { assignedAdminId: data.assignedAdminId } : {}),
    ...(data.resolution !== undefined ? { resolution: data.resolution } : {}),
    ...(["RESOLVED", "DISMISSED"].includes(nextStatus) ? {
      resolvedByAdminId: actor.id,
      resolvedAt: existing.resolvedAt ?? new Date(),
    } : {}),
  }, tx);

  const admin = await actorSnapshot(actor, tx);
  const eventType = nextStatus !== existing.status
    ? "STATUS_CHANGED"
    : data.assignedAdminId !== undefined ? "ASSIGNMENT_CHANGED" : "CASE_UPDATED";

  await db.createRefundReviewCaseEvent({
    caseId: id,
    actorAdminId: actor.id,
    actorNameSnapshot: admin?.name ?? null,
    actorRoleSnapshot: admin?.role ?? actor.role,
    eventType,
    previousStatus: existing.status,
    newStatus: updated.status,
    reason: data.reason,
    metadata: {
      assignedAdminId: updated.assignedAdminId,
      resolutionProvided: Boolean(data.resolution),
    },
  }, tx);

  await tx.adminAuditEvent.create({
    data: {
      actorAdminId: actor.id,
      actorNameSnapshot: admin?.name ?? null,
      actorRoleSnapshot: admin?.role ?? actor.role,
      action: "REFUND_REVIEW_CASE_UPDATED",
      targetType: "RefundReviewCase",
      targetId: id,
      outcome: "SUCCESS",
      reason: data.reason,
      requestId: existing.sourceWebhookEventId,
      metadata: {
        oldStatus: existing.status,
        newStatus: updated.status,
        assignedAdminId: updated.assignedAdminId,
        reasonCode: existing.reasonCode,
      },
    },
  });

  return updated;
});
