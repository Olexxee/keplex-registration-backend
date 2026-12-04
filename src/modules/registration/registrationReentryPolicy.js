const BLOCKING_PAYMENT_STATUSES = new Set([
  "PENDING",
  "SUCCESS",
  "REVERSED",
  "PARTIALLY_REFUNDED",
  "REFUNDED",
]);

export const getRegistrationPaymentBlocker = (registrationHistory = [], excludedRegistrationId = null) => {
  for (const registration of registrationHistory) {
    if (registration.id === excludedRegistrationId) continue;
    for (const payment of registration.payments ?? []) {
      const fullyRefundedAndReviewed = payment.status === "REFUNDED"
        && Array.isArray(payment.refundReviewCases)
        && payment.refundReviewCases.length > 0
        && payment.refundReviewCases.every((reviewCase) =>
          ["RESOLVED", "DISMISSED"].includes(reviewCase.status),
        );
      if (fullyRefundedAndReviewed) continue;

      if (BLOCKING_PAYMENT_STATUSES.has(payment.status)) {
        return {
          reference: payment.reference,
          status: payment.status,
          registrationStatus: registration.status,
        };
      }
    }
  }
  return null;
};
