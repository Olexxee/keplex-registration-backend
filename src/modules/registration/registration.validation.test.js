import test from "node:test";
import assert from "node:assert/strict";
import {
  createRegistrationSchema,
  verifyGuardianAuthorizationSchema,
} from "./registration.validation.js";

const base = {
  name: "Test Student",
  email: "student@example.com",
  trainingProgramId: "program-test",
};

test("registration requires an explicit age band", () => {
  assert.equal(createRegistrationSchema.safeParse(base).success, false);
  assert.equal(createRegistrationSchema.safeParse({ ...base, ageBand: "AGE_18_PLUS", privacyNoticeDocumentId: "privacy-doc", studentTermsDocumentId: "terms-doc", privacyNoticeAcknowledged: true, studentTermsAccepted: true }).success, true);
});

test("under-18 registration requires a designated guardian", () => {
  const minor = { ...base, ageBand: "AGE_13_TO_17" };
  assert.equal(createRegistrationSchema.safeParse(minor).success, false);
  assert.equal(createRegistrationSchema.safeParse({
    ...minor,
    guardian: {
      fullName: "Parent Guardian",
      email: "guardian@example.com",
      relationship: "PARENT",
    },
  }).success, true);
});

test("adult registration cannot use guardian fields to bypass age declaration", () => {
  const result = createRegistrationSchema.safeParse({
    ...base,
    ageBand: "AGE_18_PLUS",
    privacyNoticeDocumentId: "privacy-doc",
    studentTermsDocumentId: "terms-doc",
    privacyNoticeAcknowledged: true,
    studentTermsAccepted: true,
    guardian: {
      fullName: "Parent Guardian",
      email: "guardian@example.com",
      relationship: "PARENT",
    },
  });
  assert.equal(result.success, false);
});

test("guardian verification requires affirmative authorization and strict fields", () => {
  const valid = {
    verificationToken: "a".repeat(64),
    code: "123456",
    privacyNoticeDocumentId: "privacy-123",
    studentTermsDocumentId: "terms-123",
    guardianAuthorizationDocumentId: "doc-123",
    privacyNoticeAcknowledged: true,
    studentTermsAccepted: true,
    authorizationAccepted: true,
  };
  assert.equal(verifyGuardianAuthorizationSchema.safeParse(valid).success, true);
  assert.equal(verifyGuardianAuthorizationSchema.safeParse({
    ...valid,
    authorizationAccepted: false,
  }).success, false);
  assert.equal(verifyGuardianAuthorizationSchema.safeParse({
    ...valid,
    unexpected: "field",
  }).success, false);
});
