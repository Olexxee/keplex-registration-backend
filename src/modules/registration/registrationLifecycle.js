const CLOSED_STATUSES = new Set(["CANCELLED", "EXPIRED"]);

export const getRegistrationCancellationOutcome = ({
  registrationStatus,
  pendingPaymentCount = 0,
}) => {
  if (registrationStatus === "PAID") {
    return { action: "REJECT_PAID", paymentReconciliationRequired: false };
  }

  if (registrationStatus === "CANCELLED") {
    return {
      action: "ALREADY_CANCELLED",
      paymentReconciliationRequired: pendingPaymentCount > 0,
    };
  }

  if (registrationStatus === "PENDING") {
    return {
      action: "CANCEL",
      paymentReconciliationRequired: pendingPaymentCount > 0,
    };
  }

  if (CLOSED_STATUSES.has(registrationStatus)) {
    return { action: "REJECT_CLOSED", paymentReconciliationRequired: false };
  }

  return { action: "REJECT_CLOSED", paymentReconciliationRequired: false };
};
