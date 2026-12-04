import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as service from "./emailOutbox.operations.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("admin outbox summary exposes queue health and dead-letter categories without payload or raw errors", async () => {
  const suffix = crypto.randomUUID();
  const dedupeKey = `outbox-operations-summary:${suffix}`;
  let job;

  try {
    job = await prisma.emailOutbox.create({
      data: {
        type: "TRAINING_TELEGRAM_ACCESS",
        dedupeKey,
        payload: { email: "private.student@example.invalid", accessToken: "never-return-this" },
        status: "DEAD",
        attempts: 8,
        lastError: "Resend email failed (403): recipient private.student@example.invalid token=never-return-this",
      },
    });

    const summary = await service.getEmailOutboxOperationalSummary();
    const dead = summary.recentDeadJobs.find((item) => item.id === job.id);
    assert.ok(dead);
    assert.equal(dead.type, "TRAINING_TELEGRAM_ACCESS");
    assert.equal(dead.attempts, 8);
    assert.equal(dead.failureCategory, "PROVIDER_AUTHORIZATION");
    assert.equal(summary.queue.deadCount >= 1, true);
    assert.equal(Array.isArray(summary.queue.countsByStatusAndType), true);
    assert.equal(typeof summary.queue.duePending, "number");
    assert.equal(typeof summary.queue.staleProcessing, "number");
    assert.equal(typeof summary.worker.running, "boolean");
    assert.equal(typeof summary.worker.polling, "boolean");

    const serialized = JSON.stringify(summary);
    assert.equal(serialized.includes("private.student@example.invalid"), false);
    assert.equal(serialized.includes("never-return-this"), false);
    assert.equal(serialized.includes("lastError"), false);
    assert.equal(serialized.includes("payload"), false);
  } finally {
    if (job) await prisma.emailOutbox.deleteMany({ where: { id: job.id } });
  }
});
