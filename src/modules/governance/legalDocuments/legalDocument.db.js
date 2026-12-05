import { prisma } from "../../../config/prisma.js";

export const listLegalDocuments = (tx = prisma) =>
  tx.legalDocument.findMany({
    orderBy: [{ documentType: "asc" }, { updatedAt: "desc" }],
  });

export const findLegalDocumentById = (id, tx = prisma) =>
  tx.legalDocument.findUnique({ where: { id } });

export const createLegalDocument = (data, tx = prisma) =>
  tx.legalDocument.create({ data });

export const updateLegalDocument = (id, data, tx = prisma) =>
  tx.legalDocument.update({ where: { id }, data });

export const listEffectivePublishedDocuments = (documentTypes, tx = prisma) =>
  tx.legalDocument.findMany({
    where: {
      documentType: { in: documentTypes },
      status: "PUBLISHED",
      effectiveAt: { lte: new Date() },
    },
    orderBy: [
      { documentType: "asc" },
      { effectiveAt: "desc" },
      { publishedAt: "desc" },
    ],
    select: {
      id: true,
      documentType: true,
      version: true,
      title: true,
      content: true,
      contentHash: true,
      effectiveAt: true,
      publishedAt: true,
    },
  });

export const createAdminAuditEvent = (data, tx = prisma) =>
  tx.adminAuditEvent.create({ data });

export const findLatestLegalDocumentSubmission = (documentId, tx = prisma) =>
  tx.adminAuditEvent.findFirst({
    where: {
      targetType: "LegalDocument",
      targetId: documentId,
      action: "LEGAL_DOCUMENT_SUBMITTED_FOR_REVIEW",
      outcome: "SUCCESS",
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      actorAdminId: true,
      actorNameSnapshot: true,
      createdAt: true,
    },
  });

export const listLegalDocumentAuditHistory = (documentId, tx = prisma) =>
  tx.adminAuditEvent.findMany({
    where: { targetType: "LegalDocument", targetId: documentId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      actorAdminId: true,
      actorNameSnapshot: true,
      actorRoleSnapshot: true,
      action: true,
      outcome: true,
      reason: true,
      metadata: true,
      createdAt: true,
    },
  });
