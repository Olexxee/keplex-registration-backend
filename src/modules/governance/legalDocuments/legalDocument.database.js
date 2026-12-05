import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../../config/prisma.js";
import { BadRequestError, ConflictError, ForbiddenError } from "../../../classes/errorClasses.js";
import * as legalDocumentService from "./legalDocument.service.js";
import { getCompleteLegalDocumentTestContent } from "./legalDocument.testFixtures.js";

after(async () => {
  await prisma.$disconnect();
});

test("legal documents require review and super-admin approval before immutable publication", async () => {
  const suffix = crypto.randomUUID();
  const now = new Date();
  const admin = await prisma.adminUser.create({
    data: {
      name: "Legal Governance Test Admin",
      email: "legal-doc-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const superAdmin = await prisma.adminUser.create({
    data: {
      name: "Legal Governance Test Super Admin",
      email: "legal-super-" + suffix + "@example.invalid",
      passwordHash: "integration-test-hash",
      role: "SUPER_ADMIN",
      active: true,
    },
  });
  const actor = { id: admin.id, role: admin.role };
  const superActor = { id: superAdmin.id, role: superAdmin.role };

  const placeholderContent = "This draft contains enough words to pass the minimum length requirement. [[PLACEHOLDER: CONTROLLER ADDRESS]]";
  const placeholderDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "draft-" + suffix.slice(0, 25),
    title: "Draft Privacy Notice",
    content: placeholderContent,
  }, actor);

  assert.equal(placeholderDraft.status, "DRAFT");
  await assert.rejects(
    legalDocumentService.submitForReview(placeholderDraft.id, actor),
    BadRequestError,
  );

  const missingEffectiveDateDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "no-effective-" + suffix.slice(0, 20),
    title: "Privacy Notice without registry effective date",
    content: getCompleteLegalDocumentTestContent("PRIVACY_NOTICE", "no-effective-" + suffix.slice(0, 20), now),
  }, actor);
  await assert.rejects(
    legalDocumentService.submitForReview(missingEffectiveDateDraft.id, actor),
    BadRequestError,
  );

  const mismatchedVersionDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "registry-" + suffix.slice(0, 20),
    title: "Privacy Notice with mismatched content version",
    content: getCompleteLegalDocumentTestContent("PRIVACY_NOTICE", "content-version-mismatch", now),
    effectiveAt: now,
  }, actor);
  await assert.rejects(
    legalDocumentService.submitForReview(mismatchedVersionDraft.id, actor),
    BadRequestError,
  );

  const mismatchedEffectiveDateDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "date-mismatch-" + suffix.slice(0, 16),
    title: "Privacy Notice with mismatched effective date",
    content: getCompleteLegalDocumentTestContent("PRIVACY_NOTICE", "date-mismatch-" + suffix.slice(0, 16), now),
    effectiveAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  }, actor);
  await assert.rejects(
    legalDocumentService.submitForReview(mismatchedEffectiveDateDraft.id, actor),
    BadRequestError,
  );

  const incompletePrivacyDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: "incomplete-" + suffix.slice(0, 23),
    title: "Incomplete Privacy Notice",
    content: ("This content is long enough but does not contain the required privacy notice sections. ").repeat(2),
  }, actor);
  await assert.rejects(
    legalDocumentService.submitForReview(incompletePrivacyDraft.id, actor),
    BadRequestError,
  );

  const singleBracketDraft = await legalDocumentService.createDraft({
    documentType: "STUDENT_TERMS",
    version: "placeholder-" + suffix.slice(0, 25),
    title: "Student Terms with unresolved fact",
    content: "This draft is long enough for the minimum length check. [ACADEMY TO CONFIRM REFUND POLICY].",
  }, actor);
  await assert.rejects(
    legalDocumentService.submitForReview(singleBracketDraft.id, actor),
    BadRequestError,
  );

  const ordinaryCitationDraft = await legalDocumentService.createDraft({
    documentType: "WEBSITE_TERMS",
    version: "citation-" + suffix.slice(0, 25),
    title: "Terms with an ordinary citation",
    content: ("This legal text contains an ordinary bracketed citation [1] and no unresolved template values. ").repeat(2),
  }, actor);
  const citationSubmitted = await legalDocumentService.submitForReview(ordinaryCitationDraft.id, actor);
  assert.equal(citationSubmitted.status, "IN_REVIEW");

  const selfSubmittedDraft = await legalDocumentService.createDraft({
    documentType: "COOKIE_NOTICE",
    version: "self-approval-" + suffix.slice(0, 20),
    title: "Self-approval prevention test",
    content: ("This document is submitted by the same super administrator who will attempt approval. ").repeat(2),
  }, superActor);
  await legalDocumentService.submitForReview(selfSubmittedDraft.id, superActor);
  await assert.rejects(
    legalDocumentService.approveDocument(selfSubmittedDraft.id, {
      legalCounselReviewConfirmed: true,
      privacyReviewConfirmed: true,
      academyFactsVerified: true,
      approvalReference: "self-approval-" + suffix,
    }, superActor),
    ForbiddenError,
  );

  const version = "v-" + suffix.slice(0, 30);
  const initialContent = getCompleteLegalDocumentTestContent("PRIVACY_NOTICE", version, now);
  const draft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version,
    title: "KPX Academy Privacy Notice",
    content: initialContent,
    effectiveAt: now,
  }, actor);

  const revisedContent = initialContent + "\nThis revised text has been reviewed for the integration fixture.";
  const updatedDraft = await legalDocumentService.updateDraft(draft.id, {
    title: "KPX Academy Privacy Notice — Reviewed",
    content: revisedContent,
  }, actor);
  assert.equal(
    updatedDraft.contentHash,
    crypto.createHash("sha256").update(revisedContent).digest("hex"),
  );

  await assert.rejects(
    legalDocumentService.publishDocument(draft.id, superActor),
    ConflictError,
  );

  const submitted = await legalDocumentService.submitForReview(draft.id, actor);
  assert.equal(submitted.status, "IN_REVIEW");
  const evidence = {
    legalCounselReviewConfirmed: true,
    privacyReviewConfirmed: true,
    academyFactsVerified: true,
    approvalReference: "review-" + suffix,
  };
  await assert.rejects(
    legalDocumentService.approveDocument(draft.id, {}, superActor),
    BadRequestError,
  );
  await assert.rejects(
    legalDocumentService.approveDocument(draft.id, evidence, actor),
    ForbiddenError,
  );

  const returned = await legalDocumentService.requestChanges(
    draft.id,
    "Update the verified controller contact and confirm the processor list.",
    superActor,
  );
  assert.equal(returned.status, "DRAFT");

  const finalContent = revisedContent + "\nThe review feedback was resolved in this revised draft.";
  await legalDocumentService.updateDraft(draft.id, { content: finalContent }, actor);
  await legalDocumentService.submitForReview(draft.id, actor);

  const approved = await legalDocumentService.approveDocument(draft.id, evidence, superActor);
  assert.equal(approved.status, "APPROVED");
  assert.ok(approved.approvedAt);
  await assert.rejects(
    legalDocumentService.publishDocument(draft.id, actor),
    ForbiddenError,
  );

  const published = await legalDocumentService.publishDocument(draft.id, superActor);
  assert.equal(published.status, "PUBLISHED");
  assert.ok(published.publishedAt);
  assert.ok(published.effectiveAt);

  await assert.rejects(
    legalDocumentService.updateDraft(draft.id, { content: "Attempt to edit a published legal document" }, actor),
    ConflictError,
  );
  await assert.rejects(
    prisma.legalDocument.update({
      where: { id: draft.id },
      data: { content: "Direct database edit must be rejected" },
    }),
  );

  const retired = await legalDocumentService.retireDocument(draft.id, superActor);
  assert.equal(retired.status, "RETIRED");
  assert.ok(retired.retiredAt);
  await assert.rejects(
    legalDocumentService.publishDocument(draft.id, superActor),
    ConflictError,
  );

  const auditEvents = await prisma.adminAuditEvent.findMany({
    where: { targetType: "LegalDocument", targetId: draft.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  assert.deepEqual(
    auditEvents.map((event) => event.action),
    [
      "LEGAL_DOCUMENT_DRAFT_CREATED",
      "LEGAL_DOCUMENT_DRAFT_UPDATED",
      "LEGAL_DOCUMENT_SUBMITTED_FOR_REVIEW",
      "LEGAL_DOCUMENT_CHANGES_REQUESTED",
      "LEGAL_DOCUMENT_DRAFT_UPDATED",
      "LEGAL_DOCUMENT_SUBMITTED_FOR_REVIEW",
      "LEGAL_DOCUMENT_APPROVED",
      "LEGAL_DOCUMENT_PUBLISHED",
      "LEGAL_DOCUMENT_RETIRED",
    ],
  );
  assert.ok(auditEvents.every((event) => event.outcome === "SUCCESS"));
  assert.ok(auditEvents.every((event) => event.actorAdminId));
  const changesRequested = auditEvents.find((event) => event.action === "LEGAL_DOCUMENT_CHANGES_REQUESTED");
  assert.equal(changesRequested.reason, "Update the verified controller contact and confirm the processor list.");
  assert.ok(auditEvents.every((event) => [admin.name, superAdmin.name].includes(event.actorNameSnapshot)));
});
