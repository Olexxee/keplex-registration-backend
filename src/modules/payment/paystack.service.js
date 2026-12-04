import "dotenv/config";

const PAYSTACK_BASE_URL = "https://api.paystack.co";

const getSecretKey = () => {
  const secret = process.env.PAYSTACK_SECRET_KEY;

  if (!secret) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured");
  }

  return secret;
};

class PaystackApiError extends Error {
  constructor(message, httpStatus) {
    super(message);
    this.name = "PaystackApiError";
    this.httpStatus = httpStatus;
  }
}

const paystackRequest = async (path, options = {}) => {
  const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${getSecretKey()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    throw new PaystackApiError(
      result?.message || "Paystack request failed",
      response.status,
    );
  }

  return result.data;
};

export const initializePaystackTransaction = (data) =>
  paystackRequest("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const verifyPaystackTransaction = (reference) =>
  paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`, {
    method: "GET",
  });


// Refunds are separate Paystack resources. A refund reference is queried via
// the List Refunds endpoint; transaction verification is not refund proof.
export const fetchPaystackRefundByReference = async (reference) => {
  const result = await paystackRequest(`/refund?reference=${encodeURIComponent(reference)}`, {
    method: "GET",
  });
  const refunds = Array.isArray(result) ? result : [];
  return refunds.find((refund) => refund?.reference === reference) ?? null;
};
