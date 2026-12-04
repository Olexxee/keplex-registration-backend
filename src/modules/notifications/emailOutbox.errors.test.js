import test from "node:test";
import assert from "node:assert/strict";
import {
  createEmailProviderError,
  getEmailRetryDelayMs,
  summarizeEmailDeliveryError,
  getEmailFailureCategory,
} from "./emailOutbox.errors.js";

test("permanent provider 4xx failures do not consume the retry budget", () => {
  assert.equal(createEmailProviderError(400).permanent, true);
  assert.equal(createEmailProviderError(401).permanent, true);
  assert.equal(createEmailProviderError(422).permanent, true);
  assert.equal(createEmailProviderError(429).permanent, false);
  assert.equal(createEmailProviderError(500).permanent, false);
  assert.equal(createEmailProviderError(503).permanent, false);
});

test("provider error summaries retain safe diagnostics but exclude raw messages", () => {
  const error = createEmailProviderError(422, "validation_error");
  error.message = "recipient student@example.com token=private-secret";
  const summary = summarizeEmailDeliveryError(error);

  assert.equal(summary.includes("student@example.com"), false);
  assert.equal(summary.includes("private-secret"), false);
  assert.equal(summary.includes("validation_error"), true);
  assert.equal(summary.includes("422"), true);
});

test("email retry delay uses bounded exponential backoff", () => {
  assert.equal(getEmailRetryDelayMs(1), 30_000);
  assert.equal(getEmailRetryDelayMs(2), 60_000);
  assert.equal(getEmailRetryDelayMs(3), 120_000);
  assert.equal(getEmailRetryDelayMs(100), 6 * 60 * 60 * 1000);
  assert.equal(getEmailRetryDelayMs(0), 30_000);
});
test("dead-letter categories expose only safe operational classifications", () => {
  assert.equal(getEmailFailureCategory("Resend email failed (403): recipient student@example.com"), "PROVIDER_AUTHORIZATION");
  assert.equal(getEmailFailureCategory("The sender domain is not verified for this account"), "SENDER_CONFIGURATION");
  assert.equal(getEmailFailureCategory("Email delivery failed HTTP 503"), "PROVIDER_SERVER_ERROR");
  assert.equal(getEmailFailureCategory("timeout while contacting provider"), "NETWORK_OR_TIMEOUT");
  assert.equal(getEmailFailureCategory("sensitive arbitrary provider response"), "DETAILS_WITHHELD");
});
