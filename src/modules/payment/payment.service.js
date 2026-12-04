import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../classes/errorClasses.js";
import * as paymentDb from "./payment.db.js";
import * as registrationService from "../registration/registration.service.js";
import { getRegistrationSettlementAction } from "./paymentRegistrationSettlement.js";
import { getPaymentRefundSettlementStatus } from "./paymentRefundSettlement.js";
import {
  getInitializationRecoveryState,
  getInitializationUncertainMessage,
  isDefinitivePaystackInitializationRejection,
} from "./paymentInitializationRecovery.js";
import * as souvenirDb from "../souvenirs/souvenir.db.js";
import * as workshopDb from "../workshops/workshop.db.js";
import * as emailOutboxService from "../notifications/emailOutbox.service.js";
import {
  initializePaystackTransaction,
  verifyPaystackTransaction,
  fetchPaystackRefundByReference,
} from "./paystack.service.js";
import * as refundReviewCaseService from "./refundReviewCase.service.js";



export const toMinorUnits = (amount) => {
  const value = amount.toString();

  const match = value.match(/^(\d+)(?:\.(\d{1,2}))?$/);

  if (!match) {
    throw new BadRequestError(
      "The payment amount is invalid",
    );
  }

  const major = Number(match[1]);
  const minor = Number((match[2] || "").padEnd(2, "0"));

  return major * 100 + minor;
};

const createReference = () =>
  `KPX-TRN-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

const handlePaystackInitializationError = async (payment, error) => {
  if (isDefinitivePaystackInitializationRejection({
    httpStatus: error?.httpStatus,
    message: error?.message,
  })) {
    await paymentDb.updatePayment(payment.id, { status: "FAILED" });
    throw new BadRequestError(
      "Paystack rejected this checkout request. Please review the checkout details and try again.",
    );
  }

  console.error("[Payment] Paystack initialization outcome is uncertain.", {
    paymentId: payment.id,
    reference: payment.reference,
    errorName: error?.name,
    errorCode: error?.code,
    httpStatus: error?.httpStatus,
  });

  throw new ConflictError(getInitializationUncertainMessage(payment.reference));
};

const getPaymentStatus = (status) => {
  switch (status) {
    case "success":
      return "SUCCESS";

    case "failed":
      return "FAILED";

    case "abandoned":
      return "ABANDONED";

    case "reversed":
      return "REVERSED";

    default:
      return "PENDING";
  }
};

export const initializeSouvenirPayment = async ({ orderId, accessToken }) => {
  const order = await souvenirDb.findSouvenirOrderById(orderId);
  if (!order) throw new NotFoundError("Souvenir order not found");
  if (order.status !== "SUBMITTED" && order.status !== "AWAITING_PAYMENT") throw new BadRequestError("This souvenir order is not awaiting payment");
  if (order.currency !== "NGN") throw new BadRequestError("Only NGN payments are currently supported");
  const pendingPayment = await paymentDb.findPendingSouvenirPayment(order.id);
  if (pendingPayment?.authorizationUrl) {
    if (order.status === "SUBMITTED") {
      await souvenirDb.updateSouvenirOrder(order.id, { status: "AWAITING_PAYMENT" });
    }
    return {
      paymentId: pendingPayment.id,
      reference: pendingPayment.reference,
      authorizationUrl: pendingPayment.authorizationUrl,
      accessCode: pendingPayment.accessCode,
      amount: pendingPayment.amount,
      currency: pendingPayment.currency,
    };
  }
  if (pendingPayment && getInitializationRecoveryState(pendingPayment) === "RECONCILIATION_REQUIRED") {
    throw new ConflictError(getInitializationUncertainMessage(pendingPayment.reference));
  }
  const amountInMinorUnits = toMinorUnits(order.totalPriceSnapshot);
  if (amountInMinorUnits <= 0) throw new BadRequestError("Souvenir order amount must be greater than zero");
  const payment = await paymentDb.createPayment({
    souvenirOrderId: order.id, provider: "PAYSTACK",
    reference: "KPX-SOUV-" + Date.now() + "-" + crypto.randomBytes(6).toString("hex"),
    amount: order.totalPriceSnapshot, currency: order.currency, status: "PENDING",
  });
  try {
    const result = await initializePaystackTransaction({
      email: order.customerEmail, amount: String(amountInMinorUnits), currency: order.currency,
      reference: payment.reference,
      callback_url: process.env.FRONTEND_URL && accessToken
        ? process.env.FRONTEND_URL.replace(/\/+$/, "") + "/souvenirs/orders/access/" + accessToken + "?reference=" + payment.reference
        : process.env.PAYSTACK_CALLBACK_URL,
      metadata: { paymentId: payment.id, souvenirOrderId: order.id, paymentType: "SOUVENIR_ORDER" },
    });
    await paymentDb.updatePayment(payment.id, { authorizationUrl: result.authorization_url, accessCode: result.access_code });
    await souvenirDb.updateSouvenirOrder(order.id, { status: "AWAITING_PAYMENT" });
    return { paymentId: payment.id, reference: payment.reference, authorizationUrl: result.authorization_url, accessCode: result.access_code, amount: payment.amount, currency: payment.currency };
  } catch (error) {
    // A network/timeout/response-persistence failure does not prove Paystack
    // rejected the request. Keep the payment PENDING to block a second charge.
    await handlePaystackInitializationError(payment, error);
  }
};
const createWorkshopPaymentReference = () =>
  `KPX-WKS-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

const workshopPaymentResponse = (payment) => ({
  paymentId: payment.id,
  reference: payment.reference,
  authorizationUrl: payment.authorizationUrl,
  accessCode: payment.accessCode,
  amount: payment.amount,
  currency: payment.currency,
});

export const initializeWorkshopPayment = async ({ reference, token }) => {
  const accessTokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const booking = await paymentDb.findGuestWorkshopBookingForPayment(reference, accessTokenHash);
  if (!booking) throw new NotFoundError("Workshop booking not found");
  if (booking.status !== "ACCEPTED") {
    throw new ConflictError("Only an accepted workshop proposal can proceed to payment");
  }
  if (booking.proposalPrice == null) {
    throw new ConflictError("This accepted proposal has no payable amount. Contact KPX Academy");
  }
  if (booking.currency !== "NGN") {
    throw new BadRequestError("Only NGN payments are currently supported");
  }

  const latestPayment = await paymentDb.findLatestWorkshopPayment(booking.id);
  if (["SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED"].includes(latestPayment?.status)) {
    throw new ConflictError("This workshop proposal already has a settled payment. Contact the academy for review");
  }

  const pendingPayment = await paymentDb.findPendingWorkshopPayment(booking.id);
  if (pendingPayment?.authorizationUrl) return workshopPaymentResponse(pendingPayment);
  if (pendingPayment && getInitializationRecoveryState(pendingPayment) === "RECONCILIATION_REQUIRED") {
    throw new ConflictError(getInitializationUncertainMessage(pendingPayment.reference));
  }

  const amountInMinorUnits = toMinorUnits(booking.proposalPrice);
  if (amountInMinorUnits <= 0) {
    throw new BadRequestError("Workshop proposal amount must be greater than zero");
  }

  let payment;
  try {
    payment = await paymentDb.createPayment({
      workshopBookingId: booking.id,
      provider: "PAYSTACK",
      reference: createWorkshopPaymentReference(),
      amount: booking.proposalPrice,
      currency: booking.currency,
      status: "PENDING",
    });
  } catch (error) {
    if (error?.code === "P2002") {
      const concurrentPayment = await paymentDb.findPendingWorkshopPayment(booking.id);
      if (concurrentPayment?.authorizationUrl) return workshopPaymentResponse(concurrentPayment);
      throw new ConflictError("A workshop checkout is already being prepared. Try again shortly");
    }
    throw error;
  }

  try {
    const result = await initializePaystackTransaction({
      email: booking.customerEmail,
      amount: String(amountInMinorUnits),
      currency: booking.currency,
      reference: payment.reference,
      callback_url: process.env.FRONTEND_URL
        ? `${process.env.FRONTEND_URL.replace(/\/+$/, "")}/workshops/confirmation/${encodeURIComponent(reference)}/${token}?payment_reference=${encodeURIComponent(payment.reference)}`
        : process.env.PAYSTACK_CALLBACK_URL,
      metadata: {
        paymentId: payment.id,
        workshopBookingId: booking.id,
        publicReference: booking.publicReference,
        paymentType: "WORKSHOP_BOOKING",
      },
    });
    const updated = await paymentDb.updatePayment(payment.id, {
      authorizationUrl: result.authorization_url,
      accessCode: result.access_code,
    });
    return workshopPaymentResponse(updated);
  } catch (error) {
    // A network/timeout/response-persistence failure does not prove Paystack
    // rejected the request. Keep the payment PENDING to block a second charge.
    await handlePaystackInitializationError(payment, error);
  }
};

export const initializePayment = async ({
  name,
  email,
  trainingProgramId,
  ageBand,
  ageDeclaredBy,
  guardian,
  privacyNoticeDocumentId,
  studentTermsDocumentId,
  privacyNoticeAcknowledged,
  studentTermsAccepted,
}) => {
  const program = await paymentDb.findTrainingProgram(trainingProgramId);

  if (!program) throw new NotFoundError("Training program not found");
  if (!program.telegramGroupUrl) {
    throw new BadRequestError("This training program is not ready for paid registration. Contact the academy.");
  }
  if (program.currency !== "NGN") {
    throw new BadRequestError("Only NGN payments are currently supported");
  }

  const amountInMinorUnits = toMinorUnits(program.price);
  if (amountInMinorUnits <= 0) {
    throw new BadRequestError("The training program price must be greater than zero");
  }

  const preparation = await registrationService.prepareRegistration({
    name,
    email,
    trainingProgramId,
    ageBand,
    ageDeclaredBy,
    guardian,
    privacyNoticeDocumentId,
    studentTermsDocumentId,
    privacyNoticeAcknowledged,
    studentTermsAccepted,
  });

  if (preparation.guardianVerificationRequired) {
    return {
      registrationId: preparation.registration.id,
      guardianVerificationRequired: true,
      verificationToken: preparation.verificationToken,
      expiresAt: preparation.expiresAt,
      message: "A guardian verification code has been queued for delivery. Payment remains locked until the guardian completes authorization.",
    };
  }

  const registration = preparation.registration;
  const registrationPayments = await paymentDb.findRegistrationPayments(registration.id);
  const settledOrReversedPayment = registrationPayments.find((payment) =>
    ["SUCCESS", "REVERSED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status),
  );
  if (settledOrReversedPayment) {
    throw new ConflictError(
      `A previous payment requires administrative review (reference ${settledOrReversedPayment.reference}). Contact KPX Academy before starting another checkout.`,
    );
  }

  const pendingPayment = await paymentDb.findPendingRegistrationPayment(registration.id);
  if (pendingPayment?.authorizationUrl) {
    return {
      registrationId: registration.id,
      paymentId: pendingPayment.id,
      reference: pendingPayment.reference,
      authorizationUrl: pendingPayment.authorizationUrl,
      accessCode: pendingPayment.accessCode,
      amount: pendingPayment.amount,
      currency: pendingPayment.currency,
      guardianVerificationRequired: false,
    };
  }
  if (pendingPayment && getInitializationRecoveryState(pendingPayment) === "RECONCILIATION_REQUIRED") {
    throw new ConflictError(getInitializationUncertainMessage(pendingPayment.reference));
  }

  let payment;
  try {
    payment = await paymentDb.createPayment({
      registrationId: registration.id,
      provider: "PAYSTACK",
      reference: createReference(),
      amount: program.price,
      currency: program.currency,
      status: "PENDING",
      onboardingSnapshot: {
        name: registration.name,
        email: registration.email,
        programTitle: program.title,
        telegramGroupUrl: program.telegramGroupUrl,
      },
    });
  } catch (error) {
    if (error?.code === "P2002") {
      const concurrentPayment = await paymentDb.findPendingRegistrationPayment(registration.id);
      if (concurrentPayment?.authorizationUrl) {
        return {
          registrationId: registration.id,
          paymentId: concurrentPayment.id,
          reference: concurrentPayment.reference,
          authorizationUrl: concurrentPayment.authorizationUrl,
          accessCode: concurrentPayment.accessCode,
          amount: concurrentPayment.amount,
          currency: concurrentPayment.currency,
          guardianVerificationRequired: false,
        };
      }
      throw new ConflictError("A checkout is already being prepared. Try again shortly.");
    }
    throw error;
  }

  try {
    const paystackResult = await initializePaystackTransaction({
      email: registration.email,
      amount: String(amountInMinorUnits),
      currency: program.currency,
      reference: payment.reference,
      callback_url: process.env.PAYSTACK_CALLBACK_URL,
      metadata: {
        registrationId: registration.id,
        paymentId: payment.id,
        trainingProgramId: program.id,
      },
    });

    await paymentDb.updatePayment(payment.id, {
      authorizationUrl: paystackResult.authorization_url,
      accessCode: paystackResult.access_code,
    });

    return {
      registrationId: registration.id,
      paymentId: payment.id,
      reference: payment.reference,
      authorizationUrl: paystackResult.authorization_url,
      accessCode: paystackResult.access_code,
      amount: payment.amount,
      currency: payment.currency,
      guardianVerificationRequired: false,
    };
  } catch (error) {
    // A network/timeout/response-persistence failure does not prove Paystack
    // rejected the request. Keep the payment PENDING to block a second charge.
    await handlePaystackInitializationError(payment, error);
  }
};

const applyVerifiedTransaction = async (reference, transaction) => {
  return prisma.$transaction(async (tx) => {
    const payment = await paymentDb.findPaymentByReference(reference, tx);

    if (!payment) {
      throw new NotFoundError("Payment reference not found");
    }

    if (transaction.reference !== payment.reference) {
      throw new BadRequestError(
        "The verified payment reference does not match",
      );
    }

    const expectedAmount = toMinorUnits(payment.amount);

    if (Number(transaction.amount) !== expectedAmount) {
      throw new BadRequestError("The verified payment amount does not match");
    }

    if (transaction.currency !== payment.currency) {
      throw new BadRequestError("The verified payment currency does not match");
    }

    const processedRefunds = await tx.paymentRefund.aggregate({
      where: { paymentId: payment.id, status: "PROCESSED" },
      _sum: { amount: true },
    });
    const processedRefundAmountMinor = Math.round(Number(processedRefunds._sum.amount ?? 0) * 100);
    const refundSettlementStatus = getPaymentRefundSettlementStatus({
      originalAmountMinor: expectedAmount,
      processedRefundAmountMinor,
    });
    const providerStatus = getPaymentStatus(transaction.status);
    const status = refundSettlementStatus ?? providerStatus;

    // Refund-derived states are terminal for automatic payment verification.
    // In particular, a later transaction "success" response must not erase a
    // recorded refund or rerun settlement side effects.
    if (["PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status)
      || (payment.status === "REVERSED" && !refundSettlementStatus)) {
      const refundOrReversalNeedsReview = ["PARTIALLY_REFUNDED", "REFUNDED", "REVERSED"].includes(payment.status);
      return {
        reference: payment.reference,
        status: payment.status,
        registrationStatus: payment.registration?.status ?? null,
        registrationNeedsReview: refundOrReversalNeedsReview && Boolean(payment.registrationId),
        souvenirOrderStatus: payment.souvenirOrder?.status ?? null,
        souvenirPaymentNeedsReview: refundOrReversalNeedsReview && Boolean(payment.souvenirOrderId),
        workshopBookingStatus: payment.workshopBooking?.status ?? null,
        workshopPaymentNeedsReview: refundOrReversalNeedsReview && Boolean(payment.workshopBookingId),
        alreadyProcessed: true,
        refundSettlement: ["PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status),
      };
    }

    /*
     * Never downgrade an already successful payment unless Paystack reports a
     * reversal or the authoritative refund ledger establishes a refund state.
     */
    if (payment.status === "SUCCESS" && !["REVERSED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(status)) {
      return {
        reference: payment.reference,
        status: payment.status,
        registrationStatus: payment.registration?.status ?? null,
        registrationNeedsReview: getRegistrationSettlementAction({
          registrationStatus: payment.registration?.status,
          paymentStatus: status,
        }) === "REVIEW",
        souvenirOrderStatus: payment.souvenirOrder?.status ?? null,
        workshopBookingStatus: payment.workshopBooking?.status ?? null,
        workshopPaymentNeedsReview: Boolean(payment.workshopBookingId)
          && !["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(payment.workshopBooking?.status),
        alreadyProcessed: true,
      };
    }

    const updatedPayment = await paymentDb.updatePayment(
      payment.id,
      {
        status,

        providerReference:
          transaction.id != null ? String(transaction.id) : undefined,

        providerPayload: transaction,

        paidAt:
          status === "SUCCESS" ? payment.paidAt || new Date() : payment.paidAt,
      },
      tx,
    );

    /*
     * Registration state is owned by the registration module.
     *
     * We use its DB operation here because this transition
     * must happen inside the same Prisma transaction as the
     * payment update.
     */
    let registrationStatus = payment.registration?.status ?? null;
    const refundOrReversalNeedsReview = ["PARTIALLY_REFUNDED", "REFUNDED", "REVERSED"].includes(status);
    let registrationNeedsReview = refundOrReversalNeedsReview && Boolean(payment.registrationId);
    let souvenirOrderStatus = payment.souvenirOrder?.status ?? null;
    let souvenirPaymentNeedsReview = refundOrReversalNeedsReview && Boolean(payment.souvenirOrderId);
    let workshopBookingStatus = payment.workshopBooking?.status ?? null;
    let workshopPaymentNeedsReview = refundOrReversalNeedsReview && Boolean(payment.workshopBookingId);

    if (payment.registrationId && status === "SUCCESS") {
      const settlementAction = getRegistrationSettlementAction({
        registrationStatus,
        paymentStatus: status,
      });

      if (settlementAction === "REVIEW") {
        // Financial settlement is authoritative. Preserve the closed registration
        // state and require an operator to decide enrolment/refund handling.
        // Never roll back a verified Paystack success because enrolment is closed.
        registrationNeedsReview = true;
      } else if (settlementAction === "MARK_PAID") {
        const updatedRegistration = await registrationService.markRegistrationPaid(payment.registrationId, tx);
        registrationStatus = updatedRegistration.status;

        if (registrationStatus === "CANCELLED" || registrationStatus === "EXPIRED") {
          // Cancellation won the concurrent state transition. Keep the verified
          // payment SUCCESS, preserve the closed registration, and require review.
          registrationNeedsReview = true;
        } else {
          const onboardingSnapshot = payment.onboardingSnapshot ?? (payment.registration ? {
            name: payment.registration.name,
            email: payment.registration.email,
            programTitle: payment.registration.trainingProgram?.title,
            telegramGroupUrl: payment.registration.trainingProgram?.telegramGroupUrl,
          } : null);
          if (onboardingSnapshot?.telegramGroupUrl) {
            await emailOutboxService.enqueueTrainingTelegramAccessEmail(
              payment.registrationId,
              onboardingSnapshot,
              tx,
            );
          } else {
            console.error("[Payment] Payment confirmed without onboarding email: Telegram link snapshot is missing.", {
              paymentId: payment.id,
              registrationId: payment.registrationId,
            });
          }
        }
      } else if (settlementAction === "MARK_PENDING") {
        const updatedRegistration = await registrationService.markRegistrationPending(payment.registrationId, tx);
        registrationStatus = updatedRegistration.status;
      }
    }

    if (payment.registrationId && status === "REVERSED") {
      // A transaction-level reversal may represent a refund, dispute, or other
      // provider action. It is not an instruction to reopen enrolment.
      registrationNeedsReview = true;
    }

    if (payment.souvenirOrderId && status === "SUCCESS") {
      const updatedOrder = await tx.souvenirOrder.update({ where: { id: payment.souvenirOrderId }, data: { status: "PAID" } });
      souvenirOrderStatus = updatedOrder.status;
      await tx.emailOutbox.createMany({
        data: [{
          type: "SOUVENIR_NOTIFICATION",
          dedupeKey: `souvenir-order-payment-confirmed:${payment.id}`,
          payload: {
            notificationType: "ORDER_PAYMENT_CONFIRMED",
            name: updatedOrder.customerName,
            email: updatedOrder.customerEmail,
            publicReference: updatedOrder.publicReference,
            productName: updatedOrder.productNameSnapshot,
            quantity: updatedOrder.quantity,
            totalPrice: updatedOrder.totalPriceSnapshot.toString(),
            currency: updatedOrder.currency,
          },
        }],
        skipDuplicates: true,
      });
    }

    if (payment.workshopBookingId && status === "SUCCESS") {
      if (payment.workshopBooking?.status === "ACCEPTED") {
        const transitioned = await tx.workshopBooking.updateMany({
          where: { id: payment.workshopBookingId, status: "ACCEPTED" },
          data: { status: "CONFIRMED" },
        });
        if (transitioned.count === 1) {
          const booking = await tx.workshopBooking.findUnique({ where: { id: payment.workshopBookingId } });
          const history = await tx.workshopBookingHistory.create({
            data: {
              bookingId: payment.workshopBookingId,
              action: "STATUS_CHANGED",
              previousStatus: "ACCEPTED",
              newStatus: "CONFIRMED",
              previousEventDate: booking.eventDate,
              newEventDate: booking.eventDate,
              customerMessage: "Payment was verified successfully. Your workshop booking is confirmed.",
            },
          });
          await tx.emailOutbox.create({
            data: {
              type: "WORKSHOP_BOOKING_NOTIFICATION",
              dedupeKey: `workshop-payment-confirmed:${payment.id}:${history.id}`,
              workshopBookingId: payment.workshopBookingId,
              payload: {
                notificationType: "CONFIRMED",
                name: booking.customerName,
                email: booking.customerEmail,
                publicReference: booking.publicReference,
                workshopTitle: booking.workshopTitleSnapshot,
                previousStatus: "ACCEPTED",
                newStatus: "CONFIRMED",
                previousEventDate: booking.eventDate.toISOString(),
                newEventDate: booking.eventDate.toISOString(),
                customerMessage: "Your payment has been verified and your workshop booking is confirmed.",
                proposalPrice: booking.proposalPrice?.toString() ?? null,
                proposalDetails: booking.proposalDetails ?? null,
                proposalExpiresAt: booking.proposalExpiresAt?.toISOString() ?? null,
                currency: booking.currency,
              },
            },
          });
          workshopBookingStatus = "CONFIRMED";
        } else {
          const booking = await tx.workshopBooking.findUnique({ where: { id: payment.workshopBookingId } });
          workshopBookingStatus = booking?.status ?? null;
          workshopPaymentNeedsReview = booking?.status !== "CONFIRMED";
        }
      } else if (payment.workshopBooking?.status !== "CONFIRMED") {
        workshopPaymentNeedsReview = true;
      }
    } else if (payment.workshopBookingId && status === "REVERSED") {
      // Preserve the operational booking. A reversal requires an operator to
      // reconcile the provider event against work already delivered or booked.
      workshopPaymentNeedsReview = true;
    }

    return {
      reference: updatedPayment.reference,
      status: updatedPayment.status,
      registrationStatus,
      registrationNeedsReview,
      souvenirOrderStatus,
      souvenirPaymentNeedsReview,
      workshopBookingStatus,
      workshopPaymentNeedsReview,
      alreadyProcessed: false,
    };
  });
};

const REFUND_STATUS_MAP = {
  pending: "PENDING",
  processing: "PROCESSING",
  "needs-attention": "NEEDS_ATTENTION",
  failed: "FAILED",
  processed: "PROCESSED",
};

const toMajorUnitsString = (minorUnits) => (minorUnits / 100).toFixed(2);

export const processPaystackRefundWebhook = async ({ eventType, data, payloadHash }) => {
  const transactionReference = typeof data?.transaction_reference === "string"
    ? data.transaction_reference.trim()
    : "";
  const refundReference = typeof data?.refund_reference === "string" && data.refund_reference.trim()
    ? data.refund_reference.trim()
    : null;
  const eventStatus = REFUND_STATUS_MAP[data?.status] ?? null;
  const eventAmount = Number(data?.amount);
  const eventAmountValid = Number.isSafeInteger(eventAmount) && eventAmount > 0;
  const currency = typeof data?.currency === "string" ? data.currency : null;
  const domain = typeof data?.domain === "string" ? data.domain : null;

  let webhookEvent = await paymentDb.findPaystackWebhookEventByHash(payloadHash);
  if (webhookEvent?.processedAt) {
    return { received: true, duplicate: true };
  }

  if (!webhookEvent) {
    let payment = transactionReference
      ? await paymentDb.findPaymentByReference(transactionReference)
      : null;
    webhookEvent = await paymentDb.createPaystackWebhookEvent({
      payloadHash,
      eventType,
      transactionReference: transactionReference || null,
      refundReference,
      refundStatus: eventStatus,
      amount: eventAmountValid ? toMajorUnitsString(eventAmount) : null,
      currency,
      domain,
      paymentId: payment?.id ?? null,
    });
  }

  try {
    if (!transactionReference) {
      const processingError = "Missing transaction_reference; requires manual reconciliation";
      await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
        processedAt: new Date(),
        processingError,
      });
      await refundReviewCaseService.openSystemRefundReviewCase({
        sourceWebhookEventId: webhookEvent.id,
        reasonCode: "MISSING_TRANSACTION_REFERENCE",
        summary: processingError,
        details: { eventType, refundReference, currency, eventAmount: eventAmountValid ? eventAmount : null },
      });
      return { received: true, reviewRequired: true };
    }

    const payment = await paymentDb.findPaymentByReference(transactionReference);
    if (!payment) {
      const processingError = "No local payment matches transaction_reference";
      await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
        processedAt: new Date(),
        processingError,
      });
      await refundReviewCaseService.openSystemRefundReviewCase({
        sourceWebhookEventId: webhookEvent.id,
        reasonCode: "PAYMENT_NOT_FOUND",
        summary: processingError,
        details: { eventType, transactionReference, refundReference, currency, eventAmount: eventAmountValid ? eventAmount : null },
      });
      return { received: true, reviewRequired: true };
    }

    // Early lifecycle notifications may not contain refund_reference. Preserve
    // the signed event and flag it; do not invent a refund identity.
    if (!refundReference) {
      const processingError = "Paystack event has no refund_reference; requires manual reconciliation";
      await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
        processedAt: new Date(),
        paymentId: payment.id,
        processingError,
      });
      await refundReviewCaseService.openSystemRefundReviewCase({
        sourceWebhookEventId: webhookEvent.id,
        paymentId: payment.id,
        reasonCode: "MISSING_REFUND_REFERENCE",
        summary: processingError,
        details: { eventType, transactionReference, currency, eventAmount: eventAmountValid ? eventAmount : null },
      });
      return { received: true, reviewRequired: true };
    }

    const refund = await fetchPaystackRefundByReference(refundReference);
    if (!refund) {
      throw new ConflictError("Paystack has not returned the referenced refund resource yet");
    }

    const normalizedStatus = REFUND_STATUS_MAP[refund.status];
    const refundAmountMinor = Number(refund.amount);
    const refundCurrency = refund.currency;
    if (!normalizedStatus || !Number.isSafeInteger(refundAmountMinor) || refundAmountMinor <= 0) {
      throw new BadRequestError("Paystack returned an invalid refund resource");
    }
    if (refund.reference !== refundReference) {
      throw new BadRequestError("Paystack refund reference does not match the webhook");
    }
    if (refundCurrency !== payment.currency || (currency && currency !== payment.currency)) {
      throw new ConflictError("Refund currency does not match the original payment");
    }
    if (eventAmountValid && eventAmount !== refundAmountMinor) {
      throw new ConflictError("Webhook refund amount does not match Paystack's refund resource");
    }
    if (refund.transaction_reference && refund.transaction_reference !== payment.reference) {
      throw new ConflictError("Paystack refund belongs to a different transaction");
    }
    if (refund.transaction != null && payment.providerReference != null
      && String(refund.transaction) !== String(payment.providerReference)) {
      throw new ConflictError("Paystack refund transaction ID does not match the original payment");
    }

    const originalAmountMinor = toMinorUnits(payment.amount);
    if (refundAmountMinor > originalAmountMinor) {
      throw new ConflictError("Refund amount exceeds the original payment; manual review required");
    }

    const providerRefundId = refund.id != null ? String(refund.id) : null;
    const safeSnapshot = {
      id: providerRefundId,
      reference: refund.reference,
      status: normalizedStatus,
      amount: refundAmountMinor,
      currency: refundCurrency,
      deducted_amount: refund.deducted_amount != null && Number.isSafeInteger(Number(refund.deducted_amount))
        ? Number(refund.deducted_amount)
        : null,
      fully_deducted: typeof refund.fully_deducted === "boolean"
        ? refund.fully_deducted
        : refund.fully_deducted === 1 ? true
          : refund.fully_deducted === 0 ? false : null,
      refunded_at: refund.refunded_at ?? null,
      expected_at: refund.expected_at ?? null,
      domain: refund.domain ?? domain,
    };

    await prisma.$transaction(async (tx) => {
      // Serialize refund aggregation per parent payment. Without this row lock,
      // two distinct processed-refund webhooks can both read the same aggregate
      // and concurrently approve a cumulative total above the original charge.
      await paymentDb.lockPaymentRefundAggregate(payment.id, tx);
      const lockedPayment = await paymentDb.findPaymentByReference(transactionReference, tx);
      if (!lockedPayment) throw new NotFoundError("Payment reference not found");

      const existingRefund = await paymentDb.findPaymentRefundByReference(refundReference, tx);
      const otherProcessed = await tx.paymentRefund.aggregate({
        where: {
          paymentId: payment.id,
          status: "PROCESSED",
          reference: { not: refundReference },
        },
        _sum: { amount: true },
      });
      const processedBeforeMinor = Math.round(Number(otherProcessed._sum.amount ?? 0) * 100);
      if (normalizedStatus === "PROCESSED" && processedBeforeMinor + refundAmountMinor > originalAmountMinor) {
        throw new ConflictError("Cumulative processed refunds exceed the original payment");
      }

      const refundData = {
        paymentId: payment.id,
        providerRefundId,
        reference: refundReference,
        amount: toMajorUnitsString(refundAmountMinor),
        currency: refundCurrency,
        status: normalizedStatus,
        deductedAmount: safeSnapshot.deducted_amount == null
          ? null
          : toMajorUnitsString(safeSnapshot.deducted_amount),
        fullyDeducted: safeSnapshot.fully_deducted,
        refundedAt: safeSnapshot.refunded_at ? new Date(safeSnapshot.refunded_at) : null,
        expectedAt: safeSnapshot.expected_at ? new Date(safeSnapshot.expected_at) : null,
        providerSnapshot: safeSnapshot,
        lastSyncedAt: new Date(),
      };

      if (existingRefund && existingRefund.paymentId !== payment.id) {
        throw new ConflictError("Refund reference is already linked to another payment");
      }
      if (existingRefund) {
        if (toMinorUnits(existingRefund.amount) !== refundAmountMinor
          || existingRefund.currency !== refundCurrency) {
          throw new ConflictError("Refund amount or currency changed for an existing provider refund");
        }
        if (existingRefund.providerRefundId && providerRefundId
          && existingRefund.providerRefundId !== providerRefundId) {
          throw new ConflictError("Provider refund ID changed for an existing refund reference");
        }
        if (["PROCESSED", "FAILED"].includes(existingRefund.status)
          && existingRefund.status !== normalizedStatus) {
          throw new ConflictError("Paystack returned a conflicting state for a terminal refund");
        }
      }

      const savedRefund = await paymentDb.upsertPaymentRefundByReference(
        refundReference,
        refundData,
        refundData,
        tx,
      );
      await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
        paymentId: lockedPayment.id,
        refundReference,
        refundStatus: normalizedStatus,
        refundId: savedRefund.id,
        processedAt: new Date(),
        processingError: null,
      }, tx);

      const processedTotalMinor = processedBeforeMinor
        + (normalizedStatus === "PROCESSED" ? refundAmountMinor : 0);
      const aggregatePaymentStatus = getPaymentRefundSettlementStatus({
        originalAmountMinor,
        processedRefundAmountMinor: processedTotalMinor,
      });
      const refundBecameProcessed = normalizedStatus === "PROCESSED"
        && existingRefund?.status !== "PROCESSED";

      let effectivePaymentStatus = lockedPayment.status;
      if (aggregatePaymentStatus
        && ["SUCCESS", "REVERSED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(lockedPayment.status)) {
        effectivePaymentStatus = lockedPayment.status === "REFUNDED"
          ? "REFUNDED"
          : aggregatePaymentStatus;
        if (effectivePaymentStatus !== lockedPayment.status) {
          await paymentDb.updatePayment(lockedPayment.id, { status: effectivePaymentStatus }, tx);
        }
      }

      if (refundBecameProcessed && aggregatePaymentStatus) {
        const isFullyRefunded = aggregatePaymentStatus === "REFUNDED";
        await refundReviewCaseService.openSystemRefundReviewCase({
          sourceWebhookEventId: webhookEvent.id,
          paymentId: lockedPayment.id,
          refundId: savedRefund.id,
          reasonCode: isFullyRefunded
            ? "FULL_REFUND_DOWNSTREAM_REVIEW"
            : "PARTIAL_REFUND_DOWNSTREAM_REVIEW",
          summary: isFullyRefunded
            ? "The original payment has been fully refunded; downstream fulfilment requires an operator decision"
            : "A partial refund has been processed; downstream fulfilment requires an operator decision",
          details: {
            paymentReference: lockedPayment.reference,
            originalAmount: toMajorUnitsString(originalAmountMinor),
            processedRefundAmount: toMajorUnitsString(processedTotalMinor),
            currency: lockedPayment.currency,
            paymentStatusBeforeRefund: lockedPayment.status,
            paymentStatusAfterRefund: effectivePaymentStatus,
            registrationId: lockedPayment.registrationId,
            registrationStatus: lockedPayment.registration?.status ?? null,
            workshopBookingId: lockedPayment.workshopBookingId,
            workshopBookingStatus: lockedPayment.workshopBooking?.status ?? null,
            souvenirOrderId: lockedPayment.souvenirOrderId,
            souvenirOrderStatus: lockedPayment.souvenirOrder?.status ?? null,
            automaticFulfilmentMutation: false,
          },
        }, tx);
      }
    });

    return { received: true, reconciled: true, refundStatus: normalizedStatus };
  } catch (error) {
    const processingError = error?.message || "Refund reconciliation failed";
    await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, { processingError });
    const existingRefund = refundReference
      ? await paymentDb.findPaymentRefundByReference(refundReference)
      : null;
    const reasonCode = /exceed|amount|currency|transaction|identity|reference|terminal|conflicting|mismatch|different payment/i.test(processingError)
      ? "PROVIDER_DATA_MISMATCH"
      : "REFUND_RECONCILIATION_FAILED";
    await refundReviewCaseService.openSystemRefundReviewCase({
      sourceWebhookEventId: webhookEvent.id,
      paymentId: webhookEvent.paymentId ?? null,
      refundId: existingRefund?.id ?? null,
      reasonCode,
      summary: processingError.slice(0, 500),
      details: {
        eventType,
        transactionReference: transactionReference || null,
        refundReference,
        currency,
        eventAmount: eventAmountValid ? eventAmount : null,
      },
    });
    throw error;
  }
};

export const processPaystackChargeWebhook = async ({ reference, payloadHash }) => {
  const normalizedReference = typeof reference === "string" ? reference.trim() : "";
  if (!normalizedReference || !payloadHash) {
    throw new BadRequestError("A valid payment reference and webhook payload hash are required");
  }

  const payment = await paymentDb.findPaymentByReference(normalizedReference);
  const webhookEvent = await paymentDb.createPaystackWebhookEvent({
    payloadHash,
    eventType: "charge.success",
    transactionReference: normalizedReference,
    refundReference: null,
    refundStatus: null,
    amount: null,
    currency: null,
    domain: null,
    paymentId: payment?.id ?? null,
  });

  if (!webhookEvent) {
    throw new Error("Paystack webhook receipt could not be persisted");
  }
  if (webhookEvent.processedAt) {
    return { received: true, duplicate: true };
  }

  try {
    const settlement = await verifyPayment(normalizedReference);
    const reconciledPayment = await paymentDb.findPaymentByReference(normalizedReference);
    await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
      paymentId: reconciledPayment?.id ?? null,
      processedAt: new Date(),
      processingError: null,
    });

    return { received: true, reconciled: true, settlement };
  } catch (error) {
    // Keep processedAt null so Paystack redelivery or manual reconciliation
    // can retry. Never persist raw provider exceptions in the event ledger.
    await paymentDb.updatePaystackWebhookEvent(webhookEvent.id, {
      processingError: "Charge verification failed; awaiting provider retry or manual verification",
    });
    throw error;
  }
};

// Kept as a compatibility guard for any internal callers. Refund status must
// come from the dedicated Paystack refund resource, never transaction verify.
export const verifyRefund = async (reference, refundAmountInMinorUnits) => {
  const existing = await paymentDb.findPaymentByReference(reference);
  if (!existing) throw new NotFoundError("Payment reference not found");
  const refundAmount = Number(refundAmountInMinorUnits);
  if (!Number.isSafeInteger(refundAmount) || refundAmount <= 0 || refundAmount > toMinorUnits(existing.amount)) {
    throw new BadRequestError("The verified refund amount is invalid");
  }
  throw new ConflictError("Refund verification requires a Paystack refund reference");
};

export const verifyGuestWorkshopPayment = async ({ bookingReference, token, paymentReference }) => {
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const booking = await workshopDb.findGuestBookingByCredentials(bookingReference, tokenHash);

  // Do not reveal whether a payment reference belongs to a different booking.
  if (!booking) throw new NotFoundError("Workshop booking or payment reference not found");

  const payment = await paymentDb.findPaymentByReference(paymentReference);
  if (!payment || payment.workshopBookingId !== booking.id) {
    throw new NotFoundError("Workshop booking or payment reference not found");
  }

  return verifyPayment(paymentReference);
};

export const verifyPayment = async (reference) => {
  const existing = await paymentDb.findPaymentByReference(reference);

  if (!existing) {
    throw new NotFoundError("Payment reference not found");
  }

  const transaction = await verifyPaystackTransaction(reference);

  return applyVerifiedTransaction(reference, transaction);
};

export const verifyAdminCommercePayment = async (reference) => {
  const payment = await paymentDb.findPaymentByReference(reference);
  if (!payment) throw new NotFoundError("Payment reference not found");
  const isWorkshopPayment = Boolean(payment.workshopBookingId);
  const isSouvenirPayment = Boolean(payment.souvenirOrderId);
  if (payment.registrationId || isWorkshopPayment === isSouvenirPayment || payment.provider !== "PAYSTACK") {
    throw new BadRequestError("Admin verification is only available for linked workshop and souvenir Paystack payments");
  }
  return verifyPayment(reference);
};

