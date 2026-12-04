import { prisma } from "../../config/prisma.js";

export const getPaystackWebhookOperationsSnapshot = async (tx = prisma) => {
  const generatedAt = new Date();
  const [total, unprocessed, groups, recentEvents] = await Promise.all([
    tx.paystackWebhookEvent.count(),
    tx.paystackWebhookEvent.count({ where: { processedAt: null } }),
    tx.paystackWebhookEvent.groupBy({
      by: ["eventType", "processedAt"],
      _count: { _all: true },
      _min: { receivedAt: true },
    }),
    tx.paystackWebhookEvent.findMany({
      orderBy: { receivedAt: "desc" },
      take: 50,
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
        payment: {
          select: {
            id: true,
            reference: true,
            status: true,
            amount: true,
            currency: true,
          },
        },
        refund: {
          select: { id: true, reference: true, status: true, amount: true, currency: true },
        },
        reviewCases: {
          select: { id: true, reasonCode: true, status: true, createdAt: true },
          take: 5,
          orderBy: { createdAt: "desc" },
        },
      },
    }),
  ]);

  return {
    generatedAt,
    total,
    unprocessed,
    processed: total - unprocessed,
    countsByEventAndProcessingState: groups.map((group) => ({
      eventType: group.eventType,
      state: group.processedAt ? "PROCESSED" : "UNPROCESSED",
      count: group._count._all,
      oldestReceivedAt: group._min.receivedAt,
    })),
    recentEvents: recentEvents.map((event) => ({
      id: event.id,
      eventType: event.eventType,
      transactionReference: event.transactionReference,
      refundReference: event.refundReference,
      refundStatus: event.refundStatus,
      amount: event.amount?.toString() ?? null,
      currency: event.currency,
      receivedAt: event.receivedAt,
      processedAt: event.processedAt,
      reconciliationAttentionRequired: Boolean(event.processingError),
      attentionCategory: event.processingError ? "RECONCILIATION_REQUIRES_ATTENTION" : null,
      payment: event.payment ? {
        id: event.payment.id,
        reference: event.payment.reference,
        status: event.payment.status,
        amount: event.payment.amount.toString(),
        currency: event.payment.currency,
      } : null,
      refund: event.refund ? {
        id: event.refund.id,
        reference: event.refund.reference,
        status: event.refund.status,
        amount: event.refund.amount.toString(),
        currency: event.refund.currency,
      } : null,
      reviewCases: event.reviewCases,
    })),
  };
};
