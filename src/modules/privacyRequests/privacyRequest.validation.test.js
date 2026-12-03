import test from "node:test";
import assert from "node:assert/strict";
import {
  submitPrivacyRequestSchema,
  updatePrivacyRequestSchema,
} from "./privacyRequest.validation.js";

const validRequest = {
  requestType: "ACCESS",
  requesterType: "STUDENT",
  requesterName: "Test Requester",
  requesterEmail: "requester@example.com",
  details: "Please provide a copy of the personal information associated with my training registration.",
};

test("privacy request intake validates minimal requester and request details", () => {
  assert.equal(submitPrivacyRequestSchema.safeParse(validRequest).success, true);
  assert.equal(submitPrivacyRequestSchema.safeParse({ ...validRequest, requesterEmail: "invalid" }).success, false);
  assert.equal(submitPrivacyRequestSchema.safeParse({ ...validRequest, extra: "not allowed" }).success, false);
  assert.equal(submitPrivacyRequestSchema.safeParse({ ...validRequest, details: "x".repeat(5001) }).success, false);
});

test("admin identity verification requires an explicit verification method", () => {
  assert.equal(updatePrivacyRequestSchema.safeParse({ verifyIdentity: true }).success, false);
  assert.equal(updatePrivacyRequestSchema.safeParse({
    verifyIdentity: true,
    identityVerificationMethod: "EMAIL_REPLY",
  }).success, true);
});
