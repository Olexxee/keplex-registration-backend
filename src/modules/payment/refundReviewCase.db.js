import { prisma } from "../../config/prisma.js";

const refundReviewCaseInclude = {
  payment: {
    select: {
      id: true,
      reference: true,
      providerReference: true,
      amount: true,
      currency: true,
      status: true,
      paidAt: true,
      registrationId: true,
      souvenirOrderId: true,
      workshopBookingId: true,
    },
  },
  refund: {
    select: {
      id: true,
      providerRefundId: true,
      reference: true,
      amount: true,
      currency: true,
      status: true,
      refundedAt: true,
      expectedAt: true,
    },
  },
  sourceWebhookEvent: {
    select: {
      id: true,
      eventType: true,
      transactionReference: true,
      refundReference: true,
      refundStatus: true,
      amount: true,
      currency: true,
      receivedAt: true,
      processedAt: true,
      processingError: true,
    },
  },
  assignedAdmin: { select: { id: true, name: true, email: true, role: true, active: true } },
  resolvedByAdmin: { select: { id: true, name: true, email: true, role: true } },
  events: {
    orderBy: { createdAt: "asc" },
    include: { actorAdmin: { select: { id: true, name: true, role: true } } },
  },
};

export const createRefundReviewCase = (data, tx = prisma) =>
  tx.refundReviewCase.create({ data, include: refundReviewCaseInclude });

export const upsertRefundReviewCaseBySourceEvent = (sourceWebhookEventId, create, tx = prisma) =>
  tx.refundReviewCase.upsert({
    where: { sourceWebhookEventId },
    create,
    update: {},
    include: refundReviewCaseInclude,
  });

export const findRefundReviewCaseBySourceEvent = (sourceWebhookEventId, tx = prisma) =>
  tx.refundReviewCase.findUnique({ where: { sourceWebhookEventId } });

export const findRefundReviewCaseById = (id, tx = prisma) =>
  tx.refundReviewCase.findUnique({ where: { id }, include: refundReviewCaseInclude });

const refundReviewCaseListInclude = {
  payment: refundReviewCaseInclude.payment,
  refund: refundReviewCaseInclude.refund,
  sourceWebhookEvent: refundReviewCaseInclude.sourceWebhookEvent,
  assignedAdmin: refundReviewCaseInclude.assignedAdmin,
};

export const listRefundReviewCases = ({ where, skip, take }, tx = prisma) =>
  tx.refundReviewCase.findMany({
    where,
    skip,
    take,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: refundReviewCaseListInclude,
  });

export const countRefundReviewCases = (where, tx = prisma) =>
  tx.refundReviewCase.count({ where });

export const updateRefundReviewCase = (id, data, tx = prisma) =>
  tx.refundReviewCase.update({ where: { id }, data, include: refundReviewCaseInclude });

export const createRefundReviewCaseEvent = (data, tx = prisma) =>
  tx.refundReviewCaseEvent.create({ data });

export const createRefundReviewCaseEventIfMissing = (data, tx = prisma) =>
  tx.refundReviewCaseEvent.createMany({ data: [data], skipDuplicates: true });

export const lockRefundReviewCase = (id, tx = prisma) =>
  tx.$queryRaw`SELECT "id" FROM "RefundReviewCase" WHERE "id" = ${id} FOR UPDATE`;

export const listActiveRefundReviewAssignees = (tx = prisma) =>
  tx.adminUser.findMany({
    where: { active: true, role: { in: ["ADMIN", "SUPER_ADMIN"] } },
    select: { id: true, name: true, role: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
