import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../classes/errorClasses.js";
import * as legalDocumentService from "./legalDocument.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("legal documents publish as hashed immutable versions with append-only audit evidence", async () => {
  const suffix = crypto.randomUUID();
  const admin = await prisma.adminUser.create({
    data: {
      name: "Legal Governance Test Admin",
      email: `legal-doc-${suffix}@example.invalid`,
      passwordHash: "integration-test-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const actor = { id: admin.id, role: admin.role };

  const placeholderContent = `This draft contains enough words to pass the minimum length requirement. [[PLACEHOLDER: CONTROLLER ADDRESS]]`;
  const placeholderDraft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: `draft-${suffix.slice(0, 25)}`,
    title: "Draft Privacy Notice",
    content: placeholderContent,
  }, actor);

  assert.equal(placeholderDraft.status, "DRAFT");
  await assert.rejects(
    legalDocumentService.publishDocument(placeholderDraft.id, actor),
    BadRequestError,
  );

  const initialContent = "KPX Academy explains the purposes, lawful bases, recipients, retention, rights and contact details in this privacy notice. ".repeat(2);
  const draft = await legalDocumentService.createDraft({
    documentType: "PRIVACY_NOTICE",
    version: `v-${suffix.slice(0, 30)}`,
    title: "KPX Academy Privacy Notice",
    content: initialContent,
  }, actor);

  const revisedContent = `${initialContent}\nThis revised text has been reviewed for the integration fixture.`;
  const updatedDraft = await legalDocumentService.updateDraft(draft.id, {
    title: "KPX Academy Privacy Notice — Reviewed",
    content: revisedContent,
  }, actor);
  assert.equal(
    updatedDraft.contentHash,
    crypto.createHash("sha256").update(revisedContent).digest("hex"),
  );

  const published = await legalDocumentService.publishDocument(draft.id, actor);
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

  const retired = await legalDocumentService.retireDocument(draft.id, actor);
  assert.equal(retired.status, "RETIRED");
  await assert.rejects(
    legalDocumentService.publishDocument(draft.id, actor),
    ConflictError,
  );

  const auditEvents = await prisma.adminAuditEvent.findMany({
    where: { targetType: "LegalDocument", targetId: draft.id },
    orderBy: { createdAt: "asc" },
  });
  assert.deepEqual(
    auditEvents.map((event) => event.action),
    ["LEGAL_DOCUMENT_DRAFT_CREATED", "LEGAL_DOCUMENT_DRAFT_UPDATED", "LEGAL_DOCUMENT_PUBLISHED", "LEGAL_DOCUMENT_RETIRED"],
  );
  assert.ok(auditEvents.every((event) => event.outcome === "SUCCESS"));
  assert.ok(auditEvents.every((event) => event.actorNameSnapshot === admin.name));
});
