export const getInitializationRecoveryState = (payment) => {
  if (!payment || payment.status !== "PENDING") return "NEW_ATTEMPT_ALLOWED";
  if (payment.authorizationUrl) return "CHECKOUT_AVAILABLE";
  return "RECONCILIATION_REQUIRED";
};

export const getInitializationUncertainMessage = (reference) =>
  `We couldn't confirm whether Paystack created this checkout. Do not start another payment. Contact KPX Academy with reference ${reference} so the transaction can be reconciled.`;
