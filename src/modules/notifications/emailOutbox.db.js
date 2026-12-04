import { prisma } from "../../config/prisma.js";

export const enqueueEmail = (data, tx = prisma) =>
  tx.emailOutbox.createMany({ data: [data], skipDuplicates: true });

export const claimNextEmail = async (tx = prisma) => {
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  const rows = await tx.$queryRaw`
    UPDATE "EmailOutbox"
    SET "status" = 'PROCESSING'::"EmailOutboxStatus",
        "attempts" = "attempts" + 1,
        "lockedAt" = NOW(),
        "updatedAt" = NOW()
    WHERE "id" = (
      SELECT "id" FROM "EmailOutbox"
      WHERE (
        ("status" = 'PENDING'::"EmailOutboxStatus" AND "availableAt" <= NOW())
        OR ("status" = 'PROCESSING'::"EmailOutboxStatus" AND "lockedAt" < ${staleBefore})
      )
      ORDER BY "availableAt" ASC, "createdAt" ASC
      FOR UPDATE SKIP LOCKED LIMIT 1
    )
    RETURNING
      "id",
      "type",
      "dedupeKey",
      "registrationId",
      "workshopBookingId",
      "certificateId",
      "payload",
      "status",
      "attempts",
      "availableAt",
      "lockedAt",
      "lastError",
      "providerMessageId",
      "sentAt",
      "createdAt",
      "updatedAt"
  `;
  return rows[0] ?? null;
};

export const markEmailSent = (id, providerMessageId, tx = prisma) =>
  tx.emailOutbox.update({ where: { id }, data: {
    status: "SENT", sentAt: new Date(), providerMessageId, lockedAt: null, lastError: null,
  }});

export const scheduleEmailRetry = (id, availableAt, error, tx = prisma) =>
  tx.emailOutbox.update({ where: { id }, data: {
    status: "PENDING", availableAt, lockedAt: null, lastError: String(error).slice(0, 4000),
  }});

export const markEmailDead = (id, error, tx = prisma) =>
  tx.emailOutbox.update({ where: { id }, data: {
    status: "DEAD", lockedAt: null, lastError: String(error).slice(0, 4000),
  }});
export const getEmailOutboxOperationalSnapshot = async (tx = prisma) => {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000);
  const [groups, duePending, staleProcessing, deadCount, deadJobs] = await Promise.all([
    tx.emailOutbox.groupBy({
      by: ["status", "type"],
      _count: { _all: true },
      _min: { createdAt: true, availableAt: true },
    }),
    tx.emailOutbox.count({
      where: { status: "PENDING", availableAt: { lte: now } },
    }),
    tx.emailOutbox.count({
      where: { status: "PROCESSING", lockedAt: { lt: staleBefore } },
    }),
    tx.emailOutbox.count({ where: { status: "DEAD" } }),
    tx.emailOutbox.findMany({
      where: { status: "DEAD" },
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: {
        id: true,
        type: true,
        attempts: true,
        createdAt: true,
        updatedAt: true,
        lastError: true,
      },
    }),
  ]);

  return {
    generatedAt: now,
    countsByStatusAndType: groups.map((group) => ({
      status: group.status,
      type: group.type,
      count: group._count._all,
      oldestCreatedAt: group._min.createdAt,
      oldestAvailableAt: group._min.availableAt,
    })),
    duePending,
    staleProcessing,
    deadCount,
    deadJobs,
  };
};
