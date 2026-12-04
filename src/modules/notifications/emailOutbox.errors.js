const SAFE_PROVIDER_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

export const createEmailProviderError = (status, providerCode = null) => {
  const httpStatus = Number(status);
  const error = new Error(
    Number.isInteger(httpStatus) ? `Email provider rejected delivery (HTTP ${httpStatus})` : "Email provider rejected delivery",
  );
  if (Number.isInteger(httpStatus)) error.status = httpStatus;
  if (typeof providerCode === "string" && SAFE_PROVIDER_CODE.test(providerCode)) {
    error.code = providerCode;
  }
  // Retry rate limits and provider/server errors. Other 4xx responses need
  // operator correction and must not consume the retry budget repeatedly.
  error.permanent = Number.isInteger(httpStatus)
    && httpStatus >= 400
    && httpStatus < 500
    && httpStatus !== 429;
  return error;
};

export const summarizeEmailDeliveryError = (error) => {
  const parts = ["Email delivery failed"];
  if (Number.isInteger(error?.status) && error.status >= 100 && error.status <= 599) {
    parts.push(`HTTP ${error.status}`);
  }
  if (typeof error?.code === "string" && SAFE_PROVIDER_CODE.test(error.code)) {
    parts.push(`code=${error.code}`);
  } else if (error?.name === "AbortError" || error?.name === "TimeoutError") {
    parts.push("timeout");
  } else if (error?.name === "TypeError") {
    parts.push("network");
  } else if (error?.permanent) {
    parts.push("permanent_failure");
  } else {
    parts.push("transient_or_unclassified_failure");
  }
  return parts.join(" ").slice(0, 240);
};

export const getEmailRetryDelayMs = (attempt) => {
  const normalizedAttempt = Number.isInteger(attempt) ? Math.max(1, attempt) : 1;
  return Math.min(6 * 60 * 60 * 1000, 30 * 1000 * (2 ** (normalizedAttempt - 1)));
};
export const getEmailFailureCategory = (value) => {
  const message = typeof value === "string" ? value.toLowerCase() : "";
  if (/not verified|verify (the )?sender|sender.*domain|domain.*verification/.test(message)) {
    return "SENDER_CONFIGURATION";
  }
  if (/http\\s*429|\\(429\\)|rate.?limit/.test(message)) return "PROVIDER_RATE_LIMIT";
  if (/http\\s*(401|403)|\\((401|403)\\)|unauthorized|forbidden|authentication/.test(message)) {
    return "PROVIDER_AUTHORIZATION";
  }
  if (/http\\s*5[0-9]{2}|\\(5[0-9]{2}\\)|server error/.test(message)) return "PROVIDER_SERVER_ERROR";
  if (/http\\s*4[0-9]{2}|\\(4[0-9]{2}\\)|invalid recipient|recipient.*invalid/.test(message)) {
    return "PROVIDER_CLIENT_ERROR";
  }
  if (/timeout|network|fetch failed|econn/.test(message)) return "NETWORK_OR_TIMEOUT";
  return "DETAILS_WITHHELD";
};
