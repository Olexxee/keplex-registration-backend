import { prisma } from "../../config/prisma.js";

export const findPublishedGuardianAuthorizationDocument = (tx = prisma) =>
  tx.legalDocument.findFirst({
    where: {
      documentType: "GUARDIAN_AUTHORIZATION",
      status: "PUBLISHED",
      effectiveAt: { lte: new Date() },
    },
    orderBy: [{ effectiveAt: "desc" }, { publishedAt: "desc" }],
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

export const findPublishedGuardianAuthorizationDocumentById = (id, tx = prisma) =>
  tx.legalDocument.findFirst({
    where: {
      id,
      documentType: "GUARDIAN_AUTHORIZATION",
      status: "PUBLISHED",
      effectiveAt: { lte: new Date() },
    },
    select: {
      id: true,
      documentType: true,
      version: true,
      title: true,
      contentHash: true,
    },
  });

export const findLatestGuardianAuthorizationEvent = (registrationId, guardianId, tx = prisma) =>
  tx.consentEvent.findFirst({
    where: {
      registrationId,
      guardianId,
      purpose: "GUARDIAN_AUTHORIZATION",
    },
    orderBy: [{ capturedAt: "desc" }, { createdAt: "desc" }],
  });

export const createGuardianAuthorizationEvent = (data, tx = prisma) =>
  tx.consentEvent.create({ data });
