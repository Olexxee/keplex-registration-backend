import crypto from "node:crypto";
import { UnauthorizedError } from "../../classes/errorClasses.js";
import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as paymentService from "./payment.service.js";

export const getPaystackWebhookPayment = (event) => {
  if (event?.event === "charge.success") {
    const reference = event.data?.reference;
    return typeof reference === "string" && reference.trim()
      ? { type: "PAYMENT", reference: reference.trim() }
      : null;
  }

  // Paystack's refund event identifies the original transaction. The refund
  // amount is in the currency's minor unit (kobo for NGN).
  if (event?.event === "refund.processed") {
    const reference = event.data?.transaction_reference;
    const amount = Number(event.data?.amount);

    return typeof reference === "string" &&
      reference.trim() &&
      Number.isSafeInteger(amount) &&
      amount > 0
      ? { type: "REFUND", reference: reference.trim(), amount }
      : null;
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

    const webhookPayment = getPaystackWebhookPayment(req.body);

    if (webhookPayment?.type === "PAYMENT") {
      await paymentService.verifyPayment(webhookPayment.reference);
    } else if (webhookPayment?.type === "REFUND") {
      await paymentService.verifyRefund(
        webhookPayment.reference,
        webhookPayment.amount,
      );
    }

    return res.status(200).json({ received: true });
  },
);
