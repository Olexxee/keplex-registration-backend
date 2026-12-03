const CLOSED_REGISTRATION_STATUSES = new Set(["CANCELLED", "EXPIRED"]);

export const getRegistrationSettlementAction = ({ registrationStatus, paymentStatus }) => {
  if (!registrationStatus) return "NO_REGISTRATION_CHANGE";

  if (paymentStatus === "SUCCESS") {
    return CLOSED_REGISTRATION_STATUSES.has(registrationStatus)
      ? "REVIEW"
      : "MARK_PAID";
  }

  if (paymentStatus === "REVERSED") {
    return CLOSED_REGISTRATION_STATUSES.has(registrationStatus)
      ? "REVIEW"
      : "MARK_PENDING";
  }

  return "NO_REGISTRATION_CHANGE";
};
