import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as outboxDb from "./emailOutbox.db.js";

after(async () => {
  await prisma.$disconnect();
});

test("outbox claims are distinct, retries release the claim, and stale jobs are reclaimable", async () => {
  const suffix = crypto.randomUUID();
  const firstKey = `outbox-claim-a:${suffix}`;
  const secondKey = `outbox-claim-b:${suffix}`;
  const staleKey = `outbox-claim-stale:${suffix}`;
  const ids = [];

  try {
    const created = await prisma.emailOutbox.createMany({
      data: [
        { type: "TRAINING_TELEGRAM_ACCESS", dedupeKey: firstKey, payload: {} },
        { type: "TRAINING_TELEGRAM_ACCESS", dedupeKey: secondKey, payload: {} },
        {
          type: "TRAINING_TELEGRAM_ACCESS",
          dedupeKey: staleKey,
          payload: {},
          status: "PROCESSING",
          attempts: 1,
          lockedAt: new Date(Date.now() - 6 * 60 * 1000),
          availableAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      ],
    });
    assert.equal(created.count, 3);

    const rows = await prisma.emailOutbox.findMany({
      where: { dedupeKey: { in: [firstKey, secondKey, staleKey] } },
      select: { id: true, dedupeKey: true },
    });
    ids.push(...rows.map((row) => row.id));
    const byKey = new Map(rows.map((row) => [row.dedupeKey, row.id]));

    const [claimA, claimB] = await Promise.all([
      prisma.$transaction((tx) => outboxDb.claimNextEmail(tx)),
      prisma.$transaction((tx) => outboxDb.claimNextEmail(tx)),
    ]);
    assert.ok(claimA && claimB);
    assert.notEqual(claimA.id, claimB.id);
    assert.equal([claimA.id, claimB.id].every((id) => ids.includes(id)), true);

    const claimedRows = await prisma.emailOutbox.findMany({
      where: { id: { in: [claimA.id, claimB.id] } },
    });
    assert.equal(claimedRows.every((row) => row.status === "PROCESSING"), true);
    assert.equal(claimedRows.every((row) => row.attempts === 1), true);
    assert.equal(claimedRows.every((row) => row.lockedAt instanceof Date), true);

    const retryId = claimA.id;
    const retryAt = new Date(Date.now() + 60_000);
    await prisma.$transaction((tx) => outboxDb.scheduleEmailRetry(retryId, retryAt, "Email delivery failed HTTP 503", tx));
    const retryRow = await prisma.emailOutbox.findUnique({ where: { id: retryId } });
    assert.equal(retryRow.status, "PENDING");
    assert.equal(retryRow.lockedAt, null);
    assert.equal(retryRow.availableAt.getTime(), retryAt.getTime());

    await prisma.$transaction((tx) => outboxDb.markEmailDead(claimB.id, "Email delivery failed HTTP 422", tx));
    const deadRow = await prisma.emailOutbox.findUnique({ where: { id: claimB.id } });
    assert.equal(deadRow.status, "DEAD");
    assert.equal(deadRow.lockedAt, null);

    const staleClaim = await prisma.$transaction((tx) => outboxDb.claimNextEmail(tx));
    assert.equal(staleClaim.id, byKey.get(staleKey));
    assert.equal(staleClaim.attempts, 2);
    assert.equal(staleClaim.status, "PROCESSING");
  } finally {
    await prisma.emailOutbox.deleteMany({ where: { dedupeKey: { in: [firstKey, secondKey, staleKey] } } });
  }
});
