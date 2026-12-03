import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../classes/errorClasses.js";
import * as service from "./privacyRequest.service.js";

after(async () => {
  await prisma.$disconnect();
});

test("privacy request intake requires identity verification before substantive review and records audit history", async () => {
  const suffix = crypto.randomUUID();
  const admin = await prisma.adminUser.create({
    data: {
      name: "Privacy Request Test Admin",
      email: `privacy-request-${suffix}@example.invalid`,
      passwordHash: "integration-test-hash",
      role: "ADMIN",
      active: true,
    },
  });
  const actor = { id: admin.id, role: admin.role };

  const submitted = await service.submitPrivacyRequest({
    requestType: "ACCESS",
    requesterType: "STUDENT",
    requesterName: "Test Privacy Requester",
    requesterEmail: `requester-${suffix}@example.invalid`,
    details: "Please provide the personal information associated with my student registration.",
  });

  assert.match(submitted.requestReference, /^KPX-PR-\d{4}-[A-F0-9]{8}$/);
  assert.equal(submitted.status, "RECEIVED");

  const record = await prisma.privacyRequest.findUnique({
    where: { requestReference: submitted.requestReference },
  });
  assert.ok(record);
  assert.equal(record.requesterEmail, `requester-${suffix}@example.invalid`);
  assert.equal(record.identityVerifiedAt, null);
  assert.equal(record.dueAt, null);

  await assert.rejects(
    service.updateAdminPrivacyRequest(record.id, { status: "IN_REVIEW" }, actor),
    ConflictError,
  );

  const triaged = await service.updateAdminPrivacyRequest(record.id, {
    status: "IDENTITY_CHECK",
    assignedAdminId: admin.id,
  }, actor);
  assert.equal(triaged.status, "IDENTITY_CHECK");

  const verified = await service.updateAdminPrivacyRequest(record.id, {
    status: "IN_REVIEW",
    verifyIdentity: true,
    identityVerificationMethod: "EMAIL_REPLY",
    identityVerificationNote: "Verified through a reply to the known contact email. No identity document retained.",
  }, actor);
  assert.equal(verified.status, "IN_REVIEW");
  assert.ok(verified.identityVerifiedAt);

  const approved = await service.updateAdminPrivacyRequest(record.id, {
    status: "APPROVED",
    resolutionSummary: "The request was assessed and approved for fulfilment.",
  }, actor);
  assert.equal(approved.status, "APPROVED");

  const completed = await service.updateAdminPrivacyRequest(record.id, {
    status: "COMPLETED",
    resolutionSummary: "The approved response was delivered through the verified contact channel.",
  }, actor);
  assert.equal(completed.status, "COMPLETED");
  assert.ok(completed.resolvedAt);

  const auditEvents = await prisma.adminAuditEvent.findMany({
    where: { targetType: "PrivacyRequest", targetId: record.id },
    orderBy: { createdAt: "asc" },
  });
  assert.deepEqual(
    auditEvents.map((event) => event.action),
    ["PRIVACY_REQUEST_SUBMITTED", "PRIVACY_REQUEST_UPDATED", "PRIVACY_REQUEST_UPDATED", "PRIVACY_REQUEST_UPDATED", "PRIVACY_REQUEST_UPDATED"],
  );
  assert.equal(auditEvents[0].actorAdminId, null);
  assert.ok(auditEvents.slice(1).every((event) => event.actorNameSnapshot === admin.name));

  const rejectedRequest = await service.submitPrivacyRequest({
    requestType: "ERASURE",
    requesterType: "FORMER_STUDENT",
    requesterName: "Unverified Requester",
    requesterEmail: `unverified-${suffix}@example.invalid`,
  });
  const rejectedRecord = await prisma.privacyRequest.findUnique({
    where: { requestReference: rejectedRequest.requestReference },
  });
  await service.updateAdminPrivacyRequest(rejectedRecord.id, { status: "IDENTITY_CHECK" }, actor);
  await assert.rejects(
    service.updateAdminPrivacyRequest(rejectedRecord.id, { status: "REJECTED" }, actor),
    BadRequestError,
  );
  const rejected = await service.updateAdminPrivacyRequest(rejectedRecord.id, {
    status: "REJECTED",
    decisionReason: "The requester did not provide sufficient evidence of identity or authority.",
  }, actor);
  assert.equal(rejected.status, "REJECTED");
  const closed = await service.updateAdminPrivacyRequest(rejectedRecord.id, {
    status: "COMPLETED",
    resolutionSummary: "Request closed after the requester could not be verified.",
  }, actor);
  assert.equal(closed.status, "COMPLETED");
});
