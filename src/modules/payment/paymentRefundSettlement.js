export const getPaymentRefundSettlementStatus = ({
  originalAmountMinor,
  processedRefundAmountMinor,
}) => {
  if (!Number.isSafeInteger(originalAmountMinor) || originalAmountMinor <= 0) {
    throw new RangeError("Original payment amount must be a positive safe integer in minor units");
  }
  if (!Number.isSafeInteger(processedRefundAmountMinor) || processedRefundAmountMinor < 0) {
    throw new RangeError("Processed refund total must be a non-negative safe integer in minor units");
  }
  if (processedRefundAmountMinor > originalAmountMinor) {
    throw new RangeError("Processed refunds cannot exceed the original payment amount");
  }
  if (processedRefundAmountMinor === 0) return null;
  return processedRefundAmountMinor === originalAmountMinor
    ? "REFUNDED"
    : "PARTIALLY_REFUNDED";
};
