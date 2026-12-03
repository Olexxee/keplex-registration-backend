export const getInitializationRecoveryState = (payment) => {
  if (!payment || payment.status !== "PENDING") return "NEW_ATTEMPT_ALLOWED";
  if (payment.authorizationUrl) return "CHECKOUT_AVAILABLE";
  return "RECONCILIATION_REQUIRED";
};

export const isDefinitivePaystackInitializationRejection = ({ httpStatus, message = "" }) => {
  if (!Number.isInteger(httpStatus) || httpStatus < 400 || httpStatus >= 500) {
    return false;
  }

  // A duplicate-reference response means a transaction may already exist.
  if (/duplicate.{0,30}reference|reference.{0,30}(already used|already exists)/i.test(message)) {
    return false;
  }

  return true;
};

export const getInitializationUncertainMessage = (reference) =>
  `We couldn't confirm whether Paystack created this checkout. Do not start another payment. Contact KPX Academy with reference ${reference} so the transaction can be reconciled.`;
