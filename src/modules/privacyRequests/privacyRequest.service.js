import crypto from "node:crypto";
import { BadRequestError, ConflictError, NotFoundError } from "../../classes/errorClasses.js";
import { prisma } from "../../config/prisma.js";
import * as db from "./privacyRequest.db.js";

const allowedTransitions = {
  RECEIVED: ["IDENTITY_CHECK", "REJECTED"],
  IDENTITY_CHECK: ["IN_REVIEW", "AWAITING_INFORMATION", "REJECTED"],
  IN_REVIEW: ["AWAITING_INFORMATION", "APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  AWAITING_INFORMATION: ["IDENTITY_CHECK", "IN_REVIEW", "REJECTED"],
  APPROVED: ["COMPLETED"],
  PARTIALLY_APPROVED: ["COMPLETED"],
  REJECTED: ["COMPLETED"],
  COMPLETED: [],
};

const normalizeEmail = (email) => email.trim().toLowerCase();

const auditAdminAction = async (actor, action, request, metadata, tx) => {
  const admin = await tx.adminUser.findUnique({
    where: { id: actor.id },
    select: { name: true, role: true },
  });
  return db.createAdminAuditEvent({
    actorAdminId: actor.id,
    actorNameSnapshot: admin?.name ?? null,
    actorRoleSnapshot: admin?.role ?? actor.role,
    action,
    targetType: "PrivacyRequest",
    targetId: request.id,
    outcome: "SUCCESS",
    reason: metadata.reason ?? null,
    requestId: request.requestReference,
    metadata,
  }, tx);
};

export const submitPrivacyRequest = async (data) => {
  const requestReference = `KPX-PR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  return prisma.$transaction(async (tx) => {
    const request = await db.createPrivacyRequest({
      requestReference,
      requestType: data.requestType,
      requesterType: data.requesterType,
      requesterName: data.requesterName.trim(),
      requesterEmail: normalizeEmail(data.requesterEmail),
      details: data.details?.trim() || null,
      status: "RECEIVED",
    }, tx);

    await db.createAdminAuditEvent({
      action: "PRIVACY_REQUEST_SUBMITTED",
      targetType: "PrivacyRequest",
      targetId: request.id,
      outcome: "SUCCESS",
      requestId: request.requestReference,
      metadata: {
        requestType: request.requestType,
        requesterType: request.requesterType,
      },
    }, tx);

    return {
      requestReference: request.requestReference,
      status: request.status,
      receivedAt: request.receivedAt,
    };
  });
};

export const listAdminPrivacyRequests = async ({ status, requestType, page, limit }) => {
  const where = {
    ...(status ? { status } : {}),
    ...(requestType ? { requestType } : {}),
  };
  const [requests, total] = await Promise.all([
    db.listPrivacyRequests({ where, skip: (page - 1) * limit, take: limit }),
    db.countPrivacyRequests(where),
  ]);
  return {
    requests,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getAdminPrivacyRequest = async (id) => {
  const request = await db.findPrivacyRequestById(id);
  if (!request) throw new NotFoundError("Privacy request not found");
  return request;
};

export const updateAdminPrivacyRequest = async (id, data, actor) => {
  return prisma.$transaction(async (tx) => {
    const existing = await db.findPrivacyRequestById(id, tx);
    if (!existing) throw new NotFoundError("Privacy request not found");

    const nextStatus = data.status ?? existing.status;
    if (nextStatus !== existing.status && !allowedTransitions[existing.status].includes(nextStatus)) {
      throw new ConflictError(`Privacy request cannot move from ${existing.status} to ${nextStatus}`);
    }

    const identityVerifiedAt = data.verifyIdentity
      ? new Date()
      : existing.identityVerifiedAt;

    const requiresVerifiedIdentity = [
      "IN_REVIEW",
      "APPROVED",
      "PARTIALLY_APPROVED",
    ].includes(nextStatus) || (nextStatus === "COMPLETED" && existing.status !== "REJECTED");

    if (requiresVerifiedIdentity && !identityVerifiedAt) {
      throw new ConflictError("Verify the requester's identity or authority before reviewing or completing this request");
    }
    if (nextStatus === "REJECTED" && !(data.decisionReason ?? existing.decisionReason)) {
      throw new BadRequestError("A decision reason is required when rejecting a privacy request");
    }
    if (nextStatus === "COMPLETED" && !(data.resolutionSummary ?? existing.resolutionSummary)) {
      throw new BadRequestError("A resolution summary is required before completing a privacy request");
    }

    if (data.assignedAdminId) {
      const assignee = await tx.adminUser.findUnique({
        where: { id: data.assignedAdminId },
        select: { id: true, active: true },
      });
      if (!assignee?.active) throw new BadRequestError("The selected admin assignee is not active");
    }
    if (data.registrationId) {
      const registration = await tx.registration.findUnique({
        where: { id: data.registrationId },
        select: { id: true },
      });
      if (!registration) throw new BadRequestError("The selected registration does not exist");
    }
    if (data.verifyIdentity && !data.identityVerificationMethod) {
      throw new BadRequestError("Identity verification method is required");
    }

    const updated = await db.updatePrivacyRequest(id, {
      ...(data.status ? { status: data.status } : {}),
      ...(data.assignedAdminId !== undefined ? { assignedAdminId: data.assignedAdminId } : {}),
      ...(data.registrationId !== undefined ? { registrationId: data.registrationId } : {}),
      ...(data.dueAt !== undefined ? { dueAt: data.dueAt } : {}),
      ...(data.verifyIdentity ? {
        identityVerifiedAt,
        identityVerificationMethod: data.identityVerificationMethod,
        identityVerificationNote: data.identityVerificationNote ?? null,
      } : {}),
      ...(data.identityVerificationNote !== undefined && !data.verifyIdentity
        ? { identityVerificationNote: data.identityVerificationNote }
        : {}),
      ...(data.resolutionSummary !== undefined ? { resolutionSummary: data.resolutionSummary } : {}),
      ...(data.decisionReason !== undefined ? { decisionReason: data.decisionReason } : {}),
      ...(nextStatus === "COMPLETED" ? { resolvedAt: existing.resolvedAt ?? new Date() } : {}),
    }, tx);

    await auditAdminAction(actor, "PRIVACY_REQUEST_UPDATED", updated, {
      oldStatus: existing.status,
      newStatus: updated.status,
      identityVerified: Boolean(updated.identityVerifiedAt),
      assignedAdminId: updated.assignedAdminId,
      registrationId: updated.registrationId,
      reason: data.decisionReason ?? data.resolutionSummary ?? null,
    }, tx);
    return updated;
  });
};
