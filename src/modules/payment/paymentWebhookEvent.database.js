import assert from "node:assert/strict";
import test, { after } from "node:test";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as paymentService from "./payment.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("concurrent charge.success deliveries persist one receipt and settle idempotently", async () => {
  const suffix = crypto.randomUUID();
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  const reference = `KPX-WEBHOOK-${suffix}`;
  const payloadHash = crypto.createHash("sha256").update(`charge.success:${suffix}`).digest("hex");
  let program;
  let registration;
  let payment;
  let verifyCalls = 0;

  try {
    process.env.PAYSTACK_SECRET_KEY = "sk_test_charge_webhook_integration";
    program = await prisma.trainingProgram.create({
      data: {
        title: "Charge Webhook Integration",
        slug: `charge-webhook-${suffix}`,
        price: "100.00",
        currency: "NGN",
        telegramGroupUrl: "https://t.me/example-training-group",
      },
    });
    registration = await prisma.registration.create({
      data: {
        name: "Charge Webhook Test",
        email: `charge-webhook-${suffix}@example.invalid`,
        trainingProgramId: program.id,
        status: "PENDING",
      },
    });
    payment = await prisma.payment.create({
      data: {
        registrationId: registration.id,
        provider: "PAYSTACK",
        reference,
        amount: "100.00",
        currency: "NGN",
        status: "PENDING",
      },
    });

    globalThis.fetch = async (url) => {
      const requested = new URL(String(url));
      assert.equal(requested.pathname, `/transaction/verify/${encodeURIComponent(reference)}`);
      verifyCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return {
        ok: true,
        json: async () => ({
          status: true,
          data: {
            id: 7654321,
            reference,
            amount: 10000,
            currency: "NGN",
            status: "success",
          },
        }),
      };
    };

    const deliveries = await Promise.all([
      paymentService.processPaystackChargeWebhook({ reference, payloadHash }),
      paymentService.processPaystackChargeWebhook({ reference, payloadHash }),
    ]);

    assert.equal(deliveries.length, 2);
    assert.equal(deliveries.every((result) => result.received === true), true);

    const receipts = await prisma.paystackWebhookEvent.findMany({ where: { payloadHash } });
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].eventType, "charge.success");
    assert.equal(receipts[0].transactionReference, reference);
    assert.equal(receipts[0].paymentId, payment.id);
    assert.ok(receipts[0].processedAt);
    assert.equal(receipts[0].processingError, null);

    const settledPayment = await prisma.payment.findUnique({ where: { id: payment.id } });
    const settledRegistration = await prisma.registration.findUnique({ where: { id: registration.id } });
    const onboardingEmails = await prisma.emailOutbox.findMany({
      where: { registrationId: registration.id, type: "TRAINING_TELEGRAM_ACCESS" },
    });
    assert.equal(settledPayment.status, "SUCCESS");
    assert.equal(settledRegistration.status, "PAID");
    assert.equal(onboardingEmails.length, 1);

    const callsBeforeDuplicate = verifyCalls;
    const duplicate = await paymentService.processPaystackChargeWebhook({ reference, payloadHash });
    assert.deepEqual(duplicate, { received: true, duplicate: true });
    assert.equal(verifyCalls, callsBeforeDuplicate);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = originalSecret;

    await prisma.paystackWebhookEvent.deleteMany({ where: { payloadHash } });
    if (registration) {
      await prisma.emailOutbox.deleteMany({ where: { registrationId: registration.id } });
      await prisma.payment.deleteMany({ where: { registrationId: registration.id } });
      await prisma.registration.deleteMany({ where: { id: registration.id } });
    }
    if (program) await prisma.trainingProgram.deleteMany({ where: { id: program.id } });
  }
});
