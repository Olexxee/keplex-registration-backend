import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as paymentService from "./payment.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("processed partial and full refunds update only payment financial state and open downstream review", async () => {
  const suffix = crypto.randomUUID();
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  const slug = `refund-ledger-${suffix}`;
  let program;
  let registration;
  let payment;

  try {
    process.env.PAYSTACK_SECRET_KEY = "sk_test_refund_ledger_integration";
    program = await prisma.trainingProgram.create({
      data: { title: "Refund Ledger Integration", slug, price: "100.00", currency: "NGN" },
    });
    registration = await prisma.registration.create({
      data: {
        name: "Refund Ledger Test",
        email: `refund-ledger-${suffix}@example.invalid`,
        trainingProgramId: program.id,
        status: "PAID",
      },
    });
    payment = await prisma.payment.create({
      data: {
        registrationId: registration.id,
        provider: "PAYSTACK",
        reference: `KPX-REFUND-LEDGER-${suffix}`,
        amount: "100.00",
        currency: "NGN",
        status: "SUCCESS",
        paidAt: new Date(),
      },
    });

    globalThis.fetch = async (url) => {
      const requested = new URL(String(url));
      if (requested.pathname === "/refund") {
        const reference = requested.searchParams.get("reference");
        const amount = reference === `refund-a-${suffix}` ? 4000 : 6000;
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: [{
              id: `provider-${reference}`,
              reference,
              status: "processed",
              amount,
              currency: "NGN",
              transaction_reference: payment.reference,
            }],
          }),
        };
      }
      if (requested.pathname.startsWith("/transaction/verify/")) {
        return {
          ok: true,
          json: async () => ({
            status: true,
            data: {
              id: 987654,
              reference: payment.reference,
              amount: 10000,
              currency: "NGN",
              status: "reversed",
            },
          }),
        };
      }
      throw new Error(`Unexpected Paystack request: ${requested.pathname}`);
    };

    const processRefund = async (refundReference, amount) => {
      const payloadHash = crypto.createHash("sha256")
        .update(`${suffix}:${refundReference}`)
        .digest("hex");
      return paymentService.processPaystackRefundWebhook({
        eventType: "refund.processed",
        data: {
          transaction_reference: payment.reference,
          refund_reference: refundReference,
          amount,
          currency: "NGN",
          status: "processed",
        },
        payloadHash,
      });
    };

    await processRefund(`refund-a-${suffix}`, 4000);
    let currentPayment = await prisma.payment.findUnique({ where: { id: payment.id } });
    let currentRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });
    assert.equal(currentPayment.status, "PARTIALLY_REFUNDED");
    assert.equal(currentRegistration.status, "PAID");

    // Paystack may report the transaction as reversed after a refund. The
    // processed-refund ledger must win and must not reopen the registration.
    const verifiedPartial = await paymentService.verifyPayment(payment.reference);
    assert.equal(verifiedPartial.status, "PARTIALLY_REFUNDED");
    currentRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });
    assert.equal(currentRegistration.status, "PAID");

    await processRefund(`refund-b-${suffix}`, 6000);
    currentPayment = await prisma.payment.findUnique({ where: { id: payment.id } });
    currentRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });
    assert.equal(currentPayment.status, "REFUNDED");
    assert.equal(currentRegistration.status, "PAID");

    const verifiedFull = await paymentService.verifyPayment(payment.reference);
    assert.equal(verifiedFull.status, "REFUNDED");
    currentRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });
    assert.equal(currentRegistration.status, "PAID");

    const refunds = await prisma.paymentRefund.findMany({ where: { paymentId: payment.id } });
    assert.equal(refunds.length, 2);
    assert.equal(refunds.filter((refund) => refund.status === "PROCESSED").length, 2);

    const cases = await prisma.refundReviewCase.findMany({
      where: { paymentId: payment.id },
      orderBy: { createdAt: "asc" },
    });
    assert.equal(cases.length, 2);
    assert.deepEqual(cases.map((item) => item.reasonCode).sort(), [
      "FULL_REFUND_DOWNSTREAM_REVIEW",
      "PARTIAL_REFUND_DOWNSTREAM_REVIEW",
    ]);
    assert.ok(cases.every((item) => item.status === "OPEN"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = originalSecret;

    // Keep fixtures in the isolated migration-test database: refund review
    // timeline evidence is intentionally append-only and cannot be deleted.
  }
});


test("transaction-level reversal requires review and does not reopen a paid registration", async () => {
  const suffix = crypto.randomUUID();
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYSTACK_SECRET_KEY = "sk_test_refund_ledger_integration";

  const program = await prisma.trainingProgram.create({
    data: { title: "Reversal Review Integration", slug: `reversal-review-${suffix}`, price: "75.00", currency: "NGN" },
  });
  const registration = await prisma.registration.create({
    data: {
      name: "Reversal Review Test",
      email: `reversal-review-${suffix}@example.invalid`,
      trainingProgramId: program.id,
      status: "PAID",
    },
  });
  const payment = await prisma.payment.create({
    data: {
      registrationId: registration.id,
      provider: "PAYSTACK",
      reference: `KPX-REVERSAL-REVIEW-${suffix}`,
      amount: "75.00",
      currency: "NGN",
      status: "SUCCESS",
      paidAt: new Date(),
    },
  });

  try {
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: true,
        data: {
          id: 987655,
          reference: payment.reference,
          amount: 7500,
          currency: "NGN",
          status: "reversed",
        },
      }),
    });

    const result = await paymentService.verifyPayment(payment.reference);
    const currentPayment = await prisma.payment.findUnique({ where: { id: payment.id } });
    const currentRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });

    assert.equal(result.status, "REVERSED");
    assert.equal(result.registrationNeedsReview, true);
    assert.equal(currentPayment.status, "REVERSED");
    assert.equal(currentRegistration.status, "PAID");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = originalSecret;
  }
});
