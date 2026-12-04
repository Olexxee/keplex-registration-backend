import crypto from "node:crypto";
import { UnauthorizedError } from "../../classes/errorClasses.js";
import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as paymentService from "./payment.service.js";

export const getPaystackTransactionReference = (event) => {
  if (event?.event === "charge.success") {
    const reference = event.data?.reference;
    return typeof reference === "string" && reference.trim()
      ? reference.trim()
      : null;
  }

  // Paystack emits refund.processed when a refund has completed. Its
  // transaction_reference identifies the original charge to verify.
  if (event?.event === "refund.processed") {
    const reference = event.data?.transaction_reference;
    return typeof reference === "string" && reference.trim()
      ? reference.trim()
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

    // Paystack-Signature is the current header. Retain the legacy header
    // during migration for endpoints that have not yet switched over.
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

    const reference = getPaystackTransactionReference(req.body);

    if (reference) {
      // Never trust webhook payload status or amount. Fetch the original
      // transaction from Paystack and use the normal settlement transaction.
      await paymentService.verifyPayment(reference);
    }

    return res.status(200).json({ received: true });
  },
);
