import crypto from "node:crypto";
import { UnauthorizedError } from "../../classes/errorClasses.js";
import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as paymentService from "./payment.service.js";

const REFUND_WEBHOOK_EVENTS = new Set([
  "refund.pending",
  "refund.processing",
  "refund.needs-attention",
  "refund.failed",
  "refund.processed",
]);

export const getPaystackWebhookPayment = (event) => {
  if (event?.event === "charge.success") {
    const reference = event.data?.reference;
    return typeof reference === "string" && reference.trim()
      ? { type: "PAYMENT", reference: reference.trim() }
      : null;
  }

  if (REFUND_WEBHOOK_EVENTS.has(event?.event)) {
    const reference = event.data?.transaction_reference;
    return {
      type: "REFUND",
      eventType: event.event,
      reference: typeof reference === "string" && reference.trim()
        ? reference.trim()
        : null,
      refundReference: typeof event.data?.refund_reference === "string"
        ? event.data.refund_reference
        : null,
    };
  }

  return null;
};

export const handlePaystackWebhook = asyncWrapper(
  async (req, res) => {
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET;

    if (!secret) {
      throw new Error("PAYSTACK_WEBHOOK_SECRET is not configured");
    }

    const signature =
      req.headers["paystack-signature"] ??
      req.headers["x-paystack-signature"];
    const rawBody = req.rawBody;

    if (
      typeof signature !== "string" ||
      !Buffer.isBuffer(rawBody)
    ) {
      throw new UnauthorizedError("Invalid Paystack webhook signature");
    }

    const expectedSignature = crypto
      .createHmac("sha512", secret)
      .update(rawBody)
      .digest("hex");

    const supplied = Buffer.from(signature, "utf8");
    const expected = Buffer.from(expectedSignature, "utf8");

    if (
      supplied.length !== expected.length ||
      !crypto.timingSafeEqual(supplied, expected)
    ) {
      throw new UnauthorizedError("Invalid Paystack webhook signature");
    }

    const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");
    const webhookPayment = getPaystackWebhookPayment(req.body);

    if (webhookPayment?.type === "PAYMENT") {
      await paymentService.processPaystackChargeWebhook({
        reference: webhookPayment.reference,
        payloadHash,
      });
    } else if (webhookPayment?.type === "REFUND") {
      await paymentService.processPaystackRefundWebhook({
        eventType: webhookPayment.eventType,
        data: req.body.data,
        payloadHash,
      });
    }

    return res.status(200).json({ received: true });
  },
);
