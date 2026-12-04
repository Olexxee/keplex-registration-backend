import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as paymentDb from "./payment.db.js";

after(async () => {
  await prisma.$disconnect();
});

const createPayment = async (suffix) => {
  const program = await prisma.trainingProgram.create({
    data: {
      title: "Refund Aggregate Integration",
      slug: `refund-aggregate-${suffix}`,
      price: "100.00",
      currency: "NGN",
      active: true,
    },
  });
  const registration = await prisma.registration.create({
    data: {
      name: "Refund Test Student",
      email: `refund-${suffix}@example.invalid`,
      trainingProgramId: program.id,
      status: "PAID",
    },
  });
  const payment = await prisma.payment.create({
    data: {
      registrationId: registration.id,
      reference: `REFUND-AGGREGATE-${suffix}`,
      amount: "100.00",
      currency: "NGN",
      status: "SUCCESS",
    },
  });
  return { payment, registration, program };
};

const createRefund = (paymentId, reference, amount, status) => prisma.paymentRefund.create({
  data: {
    paymentId,
    reference,
    amount: amount.toFixed(2),
    currency: "NGN",
    status,
  },
});

const processedRefundTotalMinor = async (tx, paymentId) => {
  const aggregate = await tx.paymentRefund.aggregate({
    where: { paymentId, status: "PROCESSED" },
    _sum: { amount: true },
  });
  return Math.round(Number(aggregate._sum.amount ?? 0) * 100);
};

test("concurrent processed partial refunds serialize and cannot over-refund a payment", async () => {
  const { payment, registration, program } = await createPayment(crypto.randomUUID());
  try {
    const applyRefund = (reference) => prisma.$transaction(async (tx) => {
      await paymentDb.lockPaymentRefundAggregate(payment.id, tx);
      const alreadyRefunded = await processedRefundTotalMinor(tx, payment.id);
      const nextAmount = 7000;
      if (alreadyRefunded + nextAmount > 10000) {
        throw new Error("CUMULATIVE_REFUND_EXCEEDS_PAYMENT");
      }
      await tx.paymentRefund.create({
        data: {
          paymentId: payment.id,
          reference,
          amount: "70.00",
          currency: "NGN",
          status: "PROCESSED",
        },
      });
    });

    const outcomes = await Promise.allSettled([
      applyRefund(`refund-a-${crypto.randomUUID()}`),
      applyRefund(`refund-b-${crypto.randomUUID()}`),
    ]);

    assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter((outcome) => outcome.status === "rejected").length, 1);
    assert.equal(await processedRefundTotalMinor(prisma, payment.id), 7000);
    assert.equal((await prisma.payment.findUnique({ where: { id: payment.id } })).status, "SUCCESS");
  } finally {
    await prisma.paymentRefund.deleteMany({ where: { paymentId: payment.id } });
    await prisma.payment.delete({ where: { id: payment.id } });
    await prisma.registration.delete({ where: { id: registration.id } });
    await prisma.trainingProgram.delete({ where: { id: program.id } });
  }
});

test("failed refunds are excluded from the processed aggregate and partial refunds preserve payment status", async () => {
  const { payment, registration, program } = await createPayment(crypto.randomUUID());
  try {
    await createRefund(payment.id, `processed-${crypto.randomUUID()}`, 40, "PROCESSED");
    await createRefund(payment.id, `failed-${crypto.randomUUID()}`, 90, "FAILED");

    await prisma.$transaction(async (tx) => {
      await paymentDb.lockPaymentRefundAggregate(payment.id, tx);
      const alreadyRefunded = await processedRefundTotalMinor(tx, payment.id);
      assert.equal(alreadyRefunded, 4000);
      assert.ok(alreadyRefunded + 6000 <= 10000);
      await tx.paymentRefund.create({
        data: {
          paymentId: payment.id,
          reference: `processed-final-${crypto.randomUUID()}`,
          amount: "60.00",
          currency: "NGN",
          status: "PROCESSED",
        },
      });
    });

    assert.equal(await processedRefundTotalMinor(prisma, payment.id), 10000);
    assert.equal((await prisma.payment.findUnique({ where: { id: payment.id } })).status, "SUCCESS");
  } finally {
    await prisma.paymentRefund.deleteMany({ where: { paymentId: payment.id } });
    await prisma.payment.delete({ where: { id: payment.id } });
    await prisma.registration.delete({ where: { id: registration.id } });
    await prisma.trainingProgram.delete({ where: { id: program.id } });
  }
});
