import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../classes/errorClasses.js";
import * as paymentService from "../payment/payment.service.js";
import * as registrationService from "./registration.service.js";
import * as legalDocumentService from "../governance/legalDocuments/legalDocument.service.js";
import { getCompleteLegalDocumentTestContent } from "../governance/legalDocuments/legalDocument.testFixtures.js";

after(async () => {
  await prisma.$disconnect();
});

test("under-18 checkout is blocked until guardian mailbox verification and consent", async () => {
  const suffix = crypto.randomUUID();
  const now = new Date();
  const legalAdmin = await prisma.adminUser.create({
    data: {
      name: "Guardian Registration Legal Test Admin",
      email: "guardian-legal-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "SUPER_ADMIN",
      active: true,
    },
  });
  const legalActor = { id: legalAdmin.id, role: legalAdmin.role };
  const legalSubmitter = await prisma.adminUser.create({
    data: {
      name: "Guardian Registration Legal Submitter",
      email: "guardian-submitter-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const submitActor = { id: legalSubmitter.id, role: legalSubmitter.role };
  const program = await prisma.trainingProgram.create({
    data: {
      title: "Guardian Gate Integration",
      slug: `guardian-gate-${suffix}`,
      price: "100.00",
      currency: "NGN",
      active: true,
      telegramGroupUrl: "https://t.me/kpx-test-group",
    },
  });
  const createPublishedDocument = async (documentType, title, versionSuffix = suffix) => {
    const version = `test-${documentType.slice(0, 4)}-${versionSuffix.slice(0, 20)}`;
    const content = getCompleteLegalDocumentTestContent(documentType, version, now, `Test fixture: ${title}.`);
    const draft = await legalDocumentService.createDraft({
      documentType,
      version,
      title,
      content,
      effectiveAt: now,
    }, submitActor);
    await legalDocumentService.submitForReview(draft.id, submitActor);
    await legalDocumentService.approveDocument(draft.id, {
      legalCounselReviewConfirmed: true,
      privacyReviewConfirmed: true,
      academyFactsVerified: true,
      approvalReference: "integration-" + versionSuffix.slice(0, 32),
    }, legalActor);
    return legalDocumentService.publishDocument(draft.id, legalActor);
  };
  const privacyDocument = await createPublishedDocument("PRIVACY_NOTICE", "Test Privacy Notice");
  const termsDocument = await createPublishedDocument("STUDENT_TERMS", "Test Student Terms");
  const authorizationDocument = await createPublishedDocument("GUARDIAN_AUTHORIZATION", "Test Guardian Authorization");

  const input = {
    name: "Test Minor Student",
    email: `student-${suffix}@example.invalid`,
    trainingProgramId: program.id,
    ageBand: "AGE_13_TO_17",
    guardian: {
      fullName: "Test Parent Guardian",
      email: `guardian-${suffix}@example.invalid`,
      relationship: "PARENT",
    },
  };

  const pending = await paymentService.initializePayment(input);
  assert.equal(pending.guardianVerificationRequired, true);
  assert.equal(typeof pending.verificationToken, "string");
  assert.equal(pending.authorizationUrl, undefined);

  const paymentsBeforeAuthorization = await prisma.payment.count({
    where: { registrationId: pending.registrationId },
  });
  assert.equal(paymentsBeforeAuthorization, 0);

  const tokenHash = crypto.createHash("sha256").update(pending.verificationToken).digest("hex");
  const challenge = await prisma.guardianVerificationChallenge.findUnique({
    where: { challengeTokenHash: tokenHash },
  });
  assert.ok(challenge);
  assert.match(challenge.codeHash, /^[a-f0-9]{32}:[a-f0-9]{64}$/i);
  assert.equal(challenge.attempts, 0);

  const outbox = await prisma.emailOutbox.findUnique({
    where: { dedupeKey: `guardian-verification:${challenge.id}` },
  });
  assert.ok(outbox);
  assert.equal(outbox.type, "GUARDIAN_VERIFICATION");
  const deliveredCode = outbox.payload.code;
  assert.match(deliveredCode, /^\d{6}$/);

  const wrongCode = deliveredCode === "000000" ? "000001" : "000000";
  await assert.rejects(
    registrationService.verifyGuardianAuthorization({
      verificationToken: pending.verificationToken,
      code: wrongCode,
      privacyNoticeDocumentId: privacyDocument.id,
      studentTermsDocumentId: termsDocument.id,
      guardianAuthorizationDocumentId: authorizationDocument.id,
      privacyNoticeAcknowledged: true,
      studentTermsAccepted: true,
      authorizationAccepted: true,
    }),
    BadRequestError,
  );
  const afterWrongAttempt = await prisma.guardianVerificationChallenge.findUnique({ where: { id: challenge.id } });
  assert.equal(afterWrongAttempt.attempts, 1);

  const verified = await registrationService.verifyGuardianAuthorization({
    verificationToken: pending.verificationToken,
    code: deliveredCode,
    privacyNoticeDocumentId: privacyDocument.id,
    studentTermsDocumentId: termsDocument.id,
    guardianAuthorizationDocumentId: authorizationDocument.id,
    privacyNoticeAcknowledged: true,
    studentTermsAccepted: true,
    authorizationAccepted: true,
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.registrationId, pending.registrationId);

  const guardian = await prisma.registrationGuardian.findUnique({
    where: { registrationId: pending.registrationId },
  });
  assert.equal(guardian.verificationStatus, "VERIFIED");

  const consent = await prisma.consentEvent.findFirst({
    where: {
      registrationId: pending.registrationId,
      guardianId: guardian.id,
      purpose: "GUARDIAN_AUTHORIZATION",
      eventType: "GRANTED",
    },
  });
  assert.ok(consent);
  assert.equal(consent.legalDocumentId, authorizationDocument.id);

  const ready = await registrationService.prepareRegistration(input);
  assert.equal(ready.guardianVerificationRequired, false);

  const firstPendingPayment = await prisma.payment.create({
    data: {
      registrationId: pending.registrationId,
      provider: "PAYSTACK",
      reference: `KPX-TEST-${suffix}-1`,
      amount: "100.00",
      currency: "NGN",
      status: "PENDING",
    },
  });
  await assert.rejects(
    prisma.payment.create({
      data: {
        registrationId: pending.registrationId,
        provider: "PAYSTACK",
        reference: `KPX-TEST-${suffix}-2`,
        amount: "100.00",
        currency: "NGN",
        status: "PENDING",
      },
    }),
    (error) => error?.code === "P2002",
  );
  await prisma.payment.update({
    where: { id: firstPendingPayment.id },
    data: { status: "FAILED" },
  });

  await assert.rejects(
    registrationService.verifyGuardianAuthorization({
      verificationToken: pending.verificationToken,
      code: deliveredCode,
      privacyNoticeDocumentId: privacyDocument.id,
      studentTermsDocumentId: termsDocument.id,
      guardianAuthorizationDocumentId: authorizationDocument.id,
      privacyNoticeAcknowledged: true,
      studentTermsAccepted: true,
      authorizationAccepted: true,
    }),
    BadRequestError,
  );

  await assert.rejects(
    registrationService.prepareRegistration({ ...input, ageBand: "AGE_18_PLUS", guardian: undefined }),
    ConflictError,
  );

  // Publishing a replacement guardian document must not rewrite the historical
  // consent event. The existing minor registration must obtain fresh acceptance.
  const replacementAuthorization = await createPublishedDocument(
    "GUARDIAN_AUTHORIZATION",
    "Replacement Guardian Authorization",
    crypto.randomUUID(),
  );
  const previousAuthorizationConsent = await prisma.consentEvent.findUnique({
    where: { id: consent.id },
  });
  assert.equal(previousAuthorizationConsent.legalDocumentId, authorizationDocument.id);

  const replacementPending = await registrationService.prepareRegistration(input);
  assert.equal(replacementPending.guardianVerificationRequired, true);
  assert.equal(typeof replacementPending.verificationToken, "string");
  const replacementChallenge = await prisma.guardianVerificationChallenge.findFirst({
    where: {
      guardianId: guardian.id,
      consumedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(replacementChallenge);
  assert.notEqual(replacementAuthorization.id, authorizationDocument.id);
  const preservedAuthorizationConsent = await prisma.consentEvent.findUnique({
    where: { id: consent.id },
  });
  assert.equal(preservedAuthorizationConsent.legalDocumentId, authorizationDocument.id);

  const adultSuffix = crypto.randomUUID();
  const adultProgram = await prisma.trainingProgram.create({
    data: {
      title: "Adult Consent Integration",
      slug: `adult-consent-${adultSuffix}`,
      price: "100.00",
      currency: "NGN",
      active: true,
      telegramGroupUrl: "https://t.me/kpx-test-group",
    },
  });
  const adultPrivacy = await createPublishedDocument("PRIVACY_NOTICE", "Adult Privacy Notice", adultSuffix);
  const adultTerms = await createPublishedDocument("STUDENT_TERMS", "Adult Student Terms", adultSuffix);
  const adultInput = {
    name: "Adult Test Student",
    email: `adult-${adultSuffix}@example.invalid`,
    trainingProgramId: adultProgram.id,
    ageBand: "AGE_18_PLUS",
    ageDeclaredBy: "STUDENT",
    privacyNoticeDocumentId: adultPrivacy.id,
    studentTermsDocumentId: adultTerms.id,
    privacyNoticeAcknowledged: true,
    studentTermsAccepted: true,
  };
  const adultReady = await registrationService.prepareRegistration(adultInput);
  assert.equal(adultReady.guardianVerificationRequired, false);
  const adultConsentEvents = await prisma.consentEvent.findMany({
    where: { registrationId: adultReady.registration.id },
  });
  assert.equal(adultConsentEvents.length, 2);
  assert.ok(adultConsentEvents.every((event) => event.actorType === "STUDENT"));
  assert.ok(adultConsentEvents.some((event) => event.purpose === "PRIVACY_ACKNOWLEDGEMENT" && event.legalDocumentId === adultPrivacy.id));
  assert.ok(adultConsentEvents.some((event) => event.purpose === "SERVICE_TERMS" && event.legalDocumentId === adultTerms.id));

  await registrationService.prepareRegistration(adultInput);
  const adultConsentCount = await prisma.consentEvent.count({
    where: { registrationId: adultReady.registration.id },
  });
  assert.equal(adultConsentCount, 2);

  const replacementPrivacy = await createPublishedDocument(
    "PRIVACY_NOTICE",
    "Replacement Adult Privacy Notice",
    crypto.randomUUID(),
  );
  await assert.rejects(
    registrationService.prepareRegistration(adultInput),
    ConflictError,
  );
  const reacceptedAdultInput = {
    ...adultInput,
    privacyNoticeDocumentId: replacementPrivacy.id,
  };
  await registrationService.prepareRegistration(reacceptedAdultInput);
  const preservedAdultConsent = await prisma.consentEvent.findMany({
    where: {
      registrationId: adultReady.registration.id,
      purpose: "PRIVACY_ACKNOWLEDGEMENT",
    },
    orderBy: { createdAt: "asc" },
  });
  assert.equal(preservedAdultConsent.length, 2);
  assert.ok(preservedAdultConsent.some((event) => event.legalDocumentId === adultPrivacy.id));
  assert.ok(preservedAdultConsent.some((event) => event.legalDocumentId === replacementPrivacy.id));

  // Remove every guardian document from the current publication set. Adults must
  // still register, while a new minor registration must fail with a typed blocker.
  await legalDocumentService.retireDocument(replacementAuthorization.id, legalActor);
  await legalDocumentService.retireDocument(authorizationDocument.id, legalActor);
  const readinessWithoutGuardian = await legalDocumentService.getRegistrationDocuments();
  assert.deepEqual(readinessWithoutGuardian.missingTypes, []);
  assert.deepEqual(readinessWithoutGuardian.conditionalMissingTypes, ["GUARDIAN_AUTHORIZATION"]);

  const minorWithoutGuardianProgram = await prisma.trainingProgram.create({
    data: {
      title: "Minor Missing Guardian Document",
      slug: "minor-missing-guardian-" + crypto.randomUUID(),
      price: "100.00",
      currency: "NGN",
      active: true,
    },
  });
  await assert.rejects(
    registrationService.prepareRegistration({
      name: "Minor Without Guardian Document",
      email: "minor-no-guardian-" + crypto.randomUUID() + "@example.invalid",
      trainingProgramId: minorWithoutGuardianProgram.id,
      ageBand: "AGE_13_TO_17",
      ageDeclaredBy: "STUDENT",
      guardian: {
        fullName: "Parent Test",
        email: "parent-" + crypto.randomUUID() + "@example.invalid",
        relationship: "PARENT",
      },
      privacyNoticeDocumentId: readinessWithoutGuardian.documents.find((doc) => doc.documentType === "PRIVACY_NOTICE").id,
      studentTermsDocumentId: readinessWithoutGuardian.documents.find((doc) => doc.documentType === "STUDENT_TERMS").id,
      privacyNoticeAcknowledged: true,
      studentTermsAccepted: true,
    }),
    (error) => error instanceof ConflictError &&
      error.details?.some((detail) => detail.code === "LEGAL_DOCUMENT_UNAVAILABLE" &&
        detail.documentType === "GUARDIAN_AUTHORIZATION" &&
        detail.requiredFor === "MINOR_REGISTRATION"),
  );

  const adultWithoutGuardianProgram = await prisma.trainingProgram.create({
    data: {
      title: "Adult Without Guardian Document",
      slug: "adult-no-guardian-" + crypto.randomUUID(),
      price: "100.00",
      currency: "NGN",
      active: true,
    },
  });
  const adultWithoutGuardian = await registrationService.prepareRegistration({
    name: "Adult Without Guardian Authorization",
    email: "adult-no-guardian-" + crypto.randomUUID() + "@example.invalid",
    trainingProgramId: adultWithoutGuardianProgram.id,
    ageBand: "AGE_18_PLUS",
    ageDeclaredBy: "STUDENT",
    privacyNoticeDocumentId: readinessWithoutGuardian.documents.find((doc) => doc.documentType === "PRIVACY_NOTICE").id,
    studentTermsDocumentId: readinessWithoutGuardian.documents.find((doc) => doc.documentType === "STUDENT_TERMS").id,
    privacyNoticeAcknowledged: true,
    studentTermsAccepted: true,
  });
  assert.equal(adultWithoutGuardian.guardianVerificationRequired, false);

  // A draft must not satisfy a common registration requirement.
  const publishedPrivacyDocuments = await prisma.legalDocument.findMany({
    where: { documentType: "PRIVACY_NOTICE", status: "PUBLISHED" },
  });
  for (const publishedPrivacy of publishedPrivacyDocuments) {
    await legalDocumentService.retireDocument(publishedPrivacy.id, legalActor);
  }
  await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "unpublished-" + crypto.randomUUID().slice(0, 20),
    title: "Unpublished Privacy Notice Draft",
    content: ("This is an unpublished privacy notice draft and must not satisfy registration readiness. ").repeat(2),
  }, submitActor);

  const readinessWithDraftOnly = await legalDocumentService.getRegistrationDocuments();
  assert.deepEqual(readinessWithDraftOnly.missingTypes, ["PRIVACY_NOTICE"]);
  assert.ok(!readinessWithDraftOnly.documents.some((doc) => doc.documentType === "PRIVACY_NOTICE"));

  await assert.rejects(
    registrationService.prepareRegistration({
      name: "Adult Blocked By Draft Only",
      email: "adult-blocked-by-draft-" + crypto.randomUUID() + "@example.invalid",
      trainingProgramId: adultWithoutGuardianProgram.id,
      ageBand: "AGE_18_PLUS",
      ageDeclaredBy: "STUDENT",
      privacyNoticeDocumentId: replacementPrivacy.id,
      studentTermsDocumentId: readinessWithDraftOnly.documents.find((doc) => doc.documentType === "STUDENT_TERMS").id,
      privacyNoticeAcknowledged: true,
      studentTermsAccepted: true,
    }),
    (error) => error instanceof ConflictError &&
      error.details?.some((detail) => detail.code === "LEGAL_DOCUMENT_UNAVAILABLE" &&
        detail.documentType === "PRIVACY_NOTICE" &&
        detail.requiredFor === "ALL_REGISTRATIONS"),
  );

});
