import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import * as legalDocumentService from "./legalDocuments/legalDocument.service.js";
import { getCompleteLegalDocumentTestContent } from "./legalDocuments/legalDocument.testFixtures.js";

after(async () => {
  await prisma.$disconnect();
});

test("privacy governance constraints and immutable evidence are enforced by PostgreSQL", async () => {
  const suffix = randomUUID();
  const now = new Date();
  const documentVersion = `t-${suffix.slice(0, 32)}`;
  const content = getCompleteLegalDocumentTestContent("PRIVACY_NOTICE", documentVersion, now);
  const contentHash = createHash("sha256").update(content, "utf8").digest("hex");

  const program = await prisma.trainingProgram.create({
    data: {
      title: `Governance Integration ${suffix}`,
      slug: `governance-integration-${suffix}`,
      price: "100.00",
    },
  });

  const registration = await prisma.registration.create({
    data: {
      name: "Governance Integration Student",
      email: `student-${suffix}@example.invalid`,
      trainingProgramId: program.id,
    },
  });

  const ageAssessment = await prisma.registrationAgeAssessment.create({
    data: {
      registrationId: registration.id,
      ageBand: "AGE_13_TO_17",
      declaredBy: "PARENT_OR_GUARDIAN",
      assessmentMethod: "INTEGRATION_TEST",
      assessmentVersion: "1",
    },
  });

  const guardian = await prisma.registrationGuardian.create({
    data: {
      registrationId: registration.id,
      fullName: "Integration Test Guardian",
      email: `guardian-${suffix}@example.invalid`,
      relationship: "PARENT",
      verificationStatus: "VERIFIED",
      verificationMethod: "EMAIL_CHALLENGE",
      verificationRequestedAt: now,
      verifiedAt: now,
    },
  });

  const legalAdmin = await prisma.adminUser.create({
    data: {
      name: "Governance Schema Test Super Admin",
      email: "governance-legal-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "SUPER_ADMIN",
      active: true,
    },
  });
  const legalActor = { id: legalAdmin.id, role: legalAdmin.role };
  const legalSubmitter = await prisma.adminUser.create({
    data: {
      name: "Governance Schema Test Submitter",
      email: "governance-submitter-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const submitActor = { id: legalSubmitter.id, role: legalSubmitter.role };
  const draft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: documentVersion,
    title: "Integration Privacy Notice",
    content,
    effectiveAt: now,
  }, submitActor);
  await legalDocumentService.submitForReview(draft.id, submitActor);
  await legalDocumentService.approveDocument(draft.id, {
    legalCounselReviewConfirmed: true,
    privacyReviewConfirmed: true,
    academyFactsVerified: true,
    approvalReference: "integration-" + suffix.slice(0, 32),
  }, legalActor);
  const document = await legalDocumentService.publishDocument(draft.id, legalActor);
  const publicDocument = await legalDocumentService.getPublicDocument("PRIVACY_NOTICE");
  assert.equal(publicDocument.id, document.id);
  assert.equal(publicDocument.version, document.version);
  assert.equal(publicDocument.contentHash, document.contentHash);

  await assert.rejects(prisma.legalDocument.create({
    data: {
      documentType: "WEBSITE_TERMS",
      version: `direct-${suffix.slice(0, 28)}`,
      title: "Direct publication must fail",
      content,
      contentHash,
      status: "PUBLISHED",
      effectiveAt: now,
      publishedAt: now,
    },
  }));

  const unsubmittedDraft = await prisma.legalDocument.create({
    data: {
      documentType: "WEBSITE_TERMS",
      version: `no-submit-${suffix.slice(0, 25)}`,
      title: "Unsubmitted draft",
      content,
      contentHash,
      status: "DRAFT",
    },
  });
  await assert.rejects(prisma.legalDocument.update({
    where: { id: unsubmittedDraft.id },
    data: { status: "IN_REVIEW" },
  }));

  const challenge = await prisma.guardianVerificationChallenge.create({
    data: {
      guardianId: guardian.id,
      challengeTokenHash: createHash("sha256").update(`token-${suffix}`).digest("hex"),
      codeHash: createHash("sha256").update(`code-${suffix}`).digest("hex"),
      expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
    },
  });

  const consent = await prisma.consentEvent.create({
    data: {
      registrationId: registration.id,
      legalDocumentId: document.id,
      guardianId: guardian.id,
      purpose: "GUARDIAN_AUTHORIZATION",
      eventType: "GRANTED",
      actorType: "GUARDIAN",
      actorNameSnapshot: guardian.fullName,
      actorEmailSnapshot: guardian.email,
      captureMethod: "INTEGRATION_TEST",
      source: "governance.schema.database",
      idempotencyKey: `consent-${suffix}`,
    },
  });

  const audit = await prisma.adminAuditEvent.create({
    data: {
      actorNameSnapshot: "Integration Admin",
      actorRoleSnapshot: "ADMIN",
      action: "GOVERNANCE_TEST",
      targetType: "Registration",
      targetId: registration.id,
      outcome: "SUCCESS",
      requestId: `request-${suffix}`,
    },
  });

  // Consent and admin audit evidence must never be edited or deleted.
  await assert.rejects(prisma.consentEvent.update({
    where: { id: consent.id },
    data: { source: "tampered" },
  }));
  await assert.rejects(prisma.consentEvent.delete({ where: { id: consent.id } }));
  await assert.rejects(prisma.adminAuditEvent.update({
    where: { id: audit.id },
    data: { reason: "tampered" },
  }));
  await assert.rejects(prisma.adminAuditEvent.delete({ where: { id: audit.id } }));

  // Published legal text is immutable; authorized withdrawal records its timestamp.
  await assert.rejects(prisma.legalDocument.update({
    where: { id: document.id },
    data: { content: "Changed after publication" },
  }));
  const retiredDocument = await legalDocumentService.retireDocument(document.id, legalActor);
  assert.equal(retiredDocument.status, "RETIRED");
  assert.ok(retiredDocument.retiredAt);
  await assert.rejects(prisma.legalDocument.update({
    where: { id: document.id },
    data: { status: "PUBLISHED" },
  }));

  // Database check constraints defend against invalid records even if a caller bypasses validation.
  await assert.rejects(prisma.registrationGuardian.create({
    data: {
      registrationId: registration.id,
      fullName: "No Contact Guardian",
      relationship: "PARENT",
    },
  }));
  await assert.rejects(prisma.guardianVerificationChallenge.create({
    data: {
      guardianId: guardian.id,
      challengeTokenHash: createHash("sha256").update(`bad-token-${suffix}`).digest("hex"),
      codeHash: createHash("sha256").update(`bad-code-${suffix}`).digest("hex"),
      expiresAt: new Date(now.getTime() + 60_000),
      attempts: -1,
    },
  }));
  await assert.rejects(prisma.legalDocument.create({
    data: {
      documentType: "STUDENT_TERMS",
      version: `bad-hash-${suffix}`,
      title: "Invalid Hash",
      content: "Invalid",
      contentHash: "not-a-sha256-hash",
    },
  }));
  await assert.rejects(prisma.retentionPolicy.create({
    data: {
      recordType: "Registration",
      purpose: "test",
      retentionPeriodDays: 0,
      action: "REVIEW",
      trigger: "MANUAL",
      legalBasisNote: "Integration fixture",
    },
  }));

  // Retention policies cannot be activated without approval, and active terms are immutable.
  const admin = await prisma.adminUser.create({
    data: {
      name: "Retention Integration Admin",
      email: `retention-admin-${suffix}@example.invalid`,
      passwordHash: "integration-test-hash",
    },
  });
  const approver = await prisma.adminUser.create({
    data: {
      name: "Independent Retention Approver",
      email: `retention-approver-${suffix}@example.invalid`,
      passwordHash: "integration-test-hash",
    },
  });
  const retentionPolicy = await prisma.retentionPolicy.create({
    data: {
      recordType: "Registration",
      purpose: `integration-${suffix}`,
      retentionPeriodDays: 365,
      action: "REVIEW",
      trigger: "MANUAL",
      legalBasisNote: "Integration fixture pending policy review",
      createdByAdminId: admin.id,
    },
  });
  await assert.rejects(prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: { active: true },
  }));
  await assert.rejects(prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: {
      active: true,
      approvedAt: now,
      approvedByAdminId: admin.id,
      approvalReference: `SELF-APPROVAL-${suffix}`,
    },
  }));
  await prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: {
      active: true,
      approvedAt: now,
      approvedByAdminId: approver.id,
      approvalReference: `TEST-APPROVAL-${suffix}`,
    },
  });
  await assert.rejects(prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: { retentionPeriodDays: 90 },
  }));
  await assert.rejects(prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: { approvalReference: "tampered" },
  }));
  await prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: { active: false },
  });
  await assert.rejects(prisma.retentionPolicy.update({
    where: { id: retentionPolicy.id },
    data: { retentionPeriodDays: 90 },
  }));
  // Holds must start active, carry a meaningful reason, and be released with actor evidence.
  const hold = await prisma.retentionHold.create({
    data: {
      recordType: "Registration",
      recordId: registration.id,
      reason: "Preserve records for a pending legal review",
      createdByAdminId: admin.id,
    },
  });
  await assert.rejects(prisma.retentionHold.create({
    data: {
      recordType: "Registration",
      recordId: registration.id,
      reason: "Invalid direct release",
      status: "RELEASED",
      createdByAdminId: admin.id,
      releasedByAdminId: admin.id,
      releasedAt: now,
      releaseReason: "Attempt to bypass release workflow",
    },
  }));
  await assert.rejects(prisma.retentionHold.update({
    where: { id: hold.id },
    data: { status: "RELEASED" },
  }));
  await prisma.retentionHold.update({
    where: { id: hold.id },
    data: {
      status: "RELEASED",
      releasedAt: now,
      releasedByAdminId: admin.id,
      releaseReason: "Legal review concluded; preservation is no longer required",
    },
  });
  await assert.rejects(prisma.retentionHold.update({
    where: { id: hold.id },
    data: { reason: "tampered after release" },
  }));
  await assert.rejects(prisma.retentionHold.delete({ where: { id: hold.id } }));

  // Dry-run is the only permitted retention execution mode until a deliberate later migration.
  await assert.rejects(prisma.retentionExecution.create({
    data: {
      policyId: retentionPolicy.id,
      recordType: "Registration",
      recordId: registration.id,
      actionAttempted: "DELETE",
      outcome: "NEEDS_REVIEW",
      dryRun: false,
    },
  }));
  const execution = await prisma.retentionExecution.create({
    data: {
      policyId: retentionPolicy.id,
      recordType: "Registration",
      recordId: registration.id,
      actionAttempted: "REVIEW",
      outcome: "NEEDS_REVIEW",
      dryRun: true,
      actorAdminId: admin.id,
      actorType: "ADMIN",
    },
  });
  await assert.rejects(prisma.retentionExecution.update({
    where: { id: execution.id },
    data: { reason: "tampered" },
  }));
  await assert.rejects(prisma.retentionExecution.delete({ where: { id: execution.id } }));
  // Linked governance evidence prevents accidental registration deletion.
  await assert.rejects(prisma.registration.delete({ where: { id: registration.id } }));

  assert.ok(ageAssessment.id);
  assert.ok(challenge.id);
});
