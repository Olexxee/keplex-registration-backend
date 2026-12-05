import crypto from "node:crypto";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../../classes/errorClasses.js";
import { prisma } from "../../../config/prisma.js";
import * as db from "./legalDocument.db.js";

const registrationDocumentTypes = [
  "PRIVACY_NOTICE",
  "STUDENT_TERMS",
  "GUARDIAN_AUTHORIZATION",
];

const contentHash = (content) =>
  crypto.createHash("sha256").update(content, "utf8").digest("hex");

const requiredDocumentSections = {
  PRIVACY_NOTICE: [
    ["data controller identity", /^#{1,3}\s+.*(?:data controller|who is responsible)/im],
    ["personal information collected", /^#{1,3}\s+.*(?:personal information.*collect|information we collect)/im],
    ["purposes and lawful bases", /^#{1,3}\s+.*(?:lawful bases?)/im],
    ["sharing and disclosures", /^#{1,3}\s+.*(?:sharing|disclosures|service providers)/im],
    ["payment processing", /payment processing/i],
    ["storage, security and retention", /^#{1,3}\s+.*(?:storage|security|retention)/im],
    ["privacy rights and request procedures", /^#{1,3}\s+.*(?:privacy rights|data subject rights)/im],
    ["access request procedure", /request[^\n]*access/i],
    ["correction request procedure", /request[^\n]*(?:correct|rectif)/i],
    ["erasure or deletion request procedure", /request[^\n]*(?:eras|delet)/i],
    ["cookies and analytics", /^#{1,3}\s+.*(?:cookies|analytics)/im],
    ["data breach procedure", /^#{1,3}\s+.*(?:breach)/im],
    ["complaints", /^#{1,3}\s+.*(?:complaints?)/im],
    ["contact details", /(?:contact details|public contact email|privacy contact)/i],
    ["effective date", /effective date\s*:/i],
    ["document version", /version\s*:/i],
  ],
  STUDENT_TERMS: [
    ["eligibility and registration", /^#{1,3}\s+.*(?:eligibility.*registration)/im],
    ["programme access and participation", /^#{1,3}\s+.*(?:programme.*access|programme.*participation)/im],
    ["online delivery arrangements", /online|telegram/i],
    ["fees and payment", /^#{1,3}\s+.*(?:fees.*payment|payment.*fees)/im],
    ["cancellations and refunds", /^#{1,3}\s+.*(?:cancellations?|refunds?)/im],
    ["student responsibilities and conduct", /^#{1,3}\s+.*(?:student responsibilities|acceptable conduct)/im],
    ["intellectual property", /^#{1,3}\s+.*(?:intellectual property)/im],
    ["suspension and termination", /^#{1,3}\s+.*(?:suspension.*termination)/im],
    ["completion and certificates", /^#{1,3}\s+.*(?:certificates?|completion)/im],
    ["limitation of liability", /^#{1,3}\s+.*(?:liability)/im],
    ["complaints", /^#{1,3}\s+.*(?:complaints?)/im],
    ["dispute resolution", /^#{1,3}\s+.*(?:dispute resolution)/im],
    ["amendments", /^#{1,3}\s+.*(?:amendments?|changes to these terms)/im],
    ["effective date", /effective date\s*:/i],
    ["document version", /version\s*:/i],
  ],
  GUARDIAN_AUTHORIZATION: [
    ["when authorization is required", /^#{1,3}\s+.*(?:when.*authorization.*required)/im],
    ["student and guardian identity and relationship", /^#{1,3}\s+.*(?:student.*guardian.*details|guardian.*identity)/im],
    ["guardian declaration of authority", /^#{1,3}\s+.*(?:guardian declaration.*authority)/im],
    ["authorization to register and participate", /^#{1,3}\s+.*(?:authorization to register)/im],
    ["student terms acknowledgement", /^#{1,3}\s+.*(?:acknowledgement.*student terms)/im],
    ["privacy information and consent", /^#{1,3}\s+.*(?:privacy information.*consent)/im],
    ["verification and evidence", /^#{1,3}\s+.*(?:verification.*evidence)/im],
    ["emergency contact", /^#{1,3}\s+.*(?:emergency contact)/im],
    ["withdrawal or revocation", /^#{1,3}\s+.*(?:withdrawal|revocation)/im],
    ["authorization record", /^#{1,3}\s+.*(?:authorization record)/im],
    ["effective date", /effective date\s*:/i],
    ["document version", /version\s*:/i],
  ],
};

const assertPublishableContent = (document) => {
  if (!document.title?.trim() || document.content?.trim().length < 100) {
    throw new BadRequestError("A legal document must have a title and at least 100 characters of content before review submission");
  }
  if (/\[\[[\s\S]*?\]\]|\[(?:ACADEMY|COUNSEL|CONFIRM|APPROVE|VERIFY|INSERT|PLACEHOLDER|TBD|TODO|DPO)\b[^\]]*\]|\bTODO\b|\bTBD\b|TO BE CONFIRMED|PLACEHOLDER/i.test(document.content)) {
    throw new BadRequestError("The legal document still contains unresolved placeholders and cannot be submitted for review or published");
  }
  const requiredSections = requiredDocumentSections[document.documentType] ?? [];
  const missingSections = requiredSections
    .filter(([, pattern]) => !pattern.test(document.content))
    .map(([label]) => label);
  if (missingSections.length) {
    throw new BadRequestError(`Legal document is incomplete. Add the required sections: ${missingSections.join(", ")}`);
  }
  if (requiredSections.length) {
    if (!document.effectiveAt || Number.isNaN(new Date(document.effectiveAt).getTime())) {
      throw new BadRequestError("Set a valid effective date before submitting this registration document for review");
    }

    const versionLine = document.content.match(/^Version:\\s*(.+)$/im);
    if (!versionLine || versionLine[1].trim() !== document.version || /draft|tbd|placeholder/i.test(versionLine[1])) {
      throw new BadRequestError("The document's Version line must match its registry version and cannot be a draft label");
    }

    const effectiveDateLine = document.content.match(/^Effective date:\\s*(.+)$/im);
    const contentEffectiveDate = effectiveDateLine ? new Date(effectiveDateLine[1].trim()) : null;
    if (
      !contentEffectiveDate ||
      Number.isNaN(contentEffectiveDate.getTime()) ||
      contentEffectiveDate.toISOString().slice(0, 10) !== new Date(document.effectiveAt).toISOString().slice(0, 10)
    ) {
      throw new BadRequestError("The document's Effective date must be a valid date matching the registry effective date");
    }
  }
  const computedHash = contentHash(document.content);
  if (computedHash !== document.contentHash) {
    throw new ConflictError("The stored legal document hash does not match its content");
  }
};

const audit = async (actor, action, targetId, metadata, tx, reason = null) => {
  const admin = await tx.adminUser.findUnique({
    where: { id: actor.id },
    select: { name: true, role: true },
  });
  return db.createAdminAuditEvent({
    actorAdminId: actor.id,
    actorNameSnapshot: admin?.name ?? null,
    actorRoleSnapshot: admin?.role ?? actor.role,
    action,
    targetType: "LegalDocument",
    targetId,
    outcome: "SUCCESS",
    reason,
    metadata,
  }, tx);
};

export const listAdminDocuments = () => db.listLegalDocuments();

export const createDraft = async (data, actor) => {
  const hash = contentHash(data.content);
  try {
    return await prisma.$transaction(async (tx) => {
      const document = await db.createLegalDocument({
        documentType: data.documentType,
        version: data.version,
        title: data.title,
        content: data.content,
        contentHash: hash,
        status: "DRAFT",
        effectiveAt: data.effectiveAt ?? null,
      }, tx);
      await audit(actor, "LEGAL_DOCUMENT_DRAFT_CREATED", document.id, {
        documentType: document.documentType,
        version: document.version,
        contentHash: document.contentHash,
      }, tx);
      return document;
    });
  } catch (error) {
    if (error?.code === "P2002") {
      throw new ConflictError("A document with this type and version already exists");
    }
    throw error;
  }
};

export const updateDraft = async (id, data, actor) => {
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only draft legal documents can be edited. Return a document to draft through the review workflow before changing it.");
    }

    const nextContent = data.content ?? existing.content;
    const updated = await db.updateLegalDocument(id, {
      ...data,
      contentHash: contentHash(nextContent),
    }, tx);

    await audit(actor, "LEGAL_DOCUMENT_DRAFT_UPDATED", id, {
      documentType: updated.documentType,
      version: updated.version,
      contentHash: updated.contentHash,
    }, tx);
    return updated;
  });
};

const assertRole = (actor, allowedRoles, message) => {
  if (!allowedRoles.includes(actor?.role)) throw new ForbiddenError(message);
};

export const submitForReview = async (id, actor) => {
  assertRole(actor, ["ADMIN", "SUPER_ADMIN"], "You are not authorized to submit legal documents for review");
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "DRAFT") throw new ConflictError("Only a draft legal document can be submitted for review");
    assertPublishableContent(existing);
    const submittedAt = new Date();
    const updated = await db.updateLegalDocument(id, { status: "IN_REVIEW", submittedAt }, tx);
    await audit(actor, "LEGAL_DOCUMENT_SUBMITTED_FOR_REVIEW", id, {
      documentType: updated.documentType,
      version: updated.version,
      contentHash: updated.contentHash,
      submittedAt: submittedAt.toISOString(),
    }, tx);
    return updated;
  });
};

export const requestChanges = async (id, reason, actor) => {
  assertRole(actor, ["SUPER_ADMIN"], "Only a super administrator can return a legal document for changes");
  if (typeof reason !== "string" || reason.trim().length < 10 || reason.trim().length > 1000) {
    throw new BadRequestError("A review change request must include a reason between 10 and 1000 characters");
  }
  const normalizedReason = reason.trim();
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "IN_REVIEW") throw new ConflictError("Only a document under review can be returned for changes");
    const reviewedAt = new Date();
    const updated = await db.updateLegalDocument(id, { status: "DRAFT", reviewedAt }, tx);
    await audit(actor, "LEGAL_DOCUMENT_CHANGES_REQUESTED", id, {
      documentType: updated.documentType,
      version: updated.version,
      reason: normalizedReason,
      reviewedAt: reviewedAt.toISOString(),
    }, tx, normalizedReason);
    return updated;
  });
};

export const approveDocument = async (id, evidence, actor) => {
  assertRole(actor, ["SUPER_ADMIN"], "Only a super administrator can approve legal documents");
  const approvalReference = typeof evidence?.approvalReference === "string"
    ? evidence.approvalReference.trim()
    : "";
  if (
    evidence?.legalCounselReviewConfirmed !== true ||
    evidence?.privacyReviewConfirmed !== true ||
    evidence?.academyFactsVerified !== true ||
    approvalReference.length < 3 ||
    approvalReference.length > 120
  ) {
    throw new BadRequestError("Approval requires confirmed legal counsel review, privacy review, Academy fact verification and a valid review reference");
  }
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "IN_REVIEW") throw new ConflictError("Only a document under review can be approved");
    const submission = await db.findLatestLegalDocumentSubmission(id, tx);
    if (!submission || submission.actorAdminId === actor.id) {
      throw new ForbiddenError("A different administrator must approve a legal document than the administrator who submitted it");
    }
    assertPublishableContent(existing);
    const reviewedAt = new Date();
    const approvedAt = reviewedAt;
    const updated = await db.updateLegalDocument(id, {
      status: "APPROVED",
      reviewedAt,
      approvedAt,
    }, tx);
    await audit(actor, "LEGAL_DOCUMENT_APPROVED", id, {
      documentType: updated.documentType,
      version: updated.version,
      contentHash: updated.contentHash,
      approvalReference,
      legalCounselReviewConfirmed: evidence.legalCounselReviewConfirmed,
      privacyReviewConfirmed: evidence.privacyReviewConfirmed,
      academyFactsVerified: evidence.academyFactsVerified,
      reviewedAt: reviewedAt.toISOString(),
      approvedAt: approvedAt.toISOString(),
    }, tx);
    return updated;
  });
};

export const publishDocument = async (id, actor) => {
  assertRole(actor, ["SUPER_ADMIN"], "Only a super administrator can publish approved legal documents");
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "APPROVED") {
      throw new ConflictError("Only an approved legal document can be published");
    }

    assertPublishableContent(existing);
    const publishedAt = new Date();
    const updated = await db.updateLegalDocument(id, {
      status: "PUBLISHED",
      effectiveAt: existing.effectiveAt ?? publishedAt,
      publishedAt,
    }, tx);

    await audit(actor, "LEGAL_DOCUMENT_PUBLISHED", id, {
      documentType: updated.documentType,
      version: updated.version,
      contentHash: updated.contentHash,
      effectiveAt: updated.effectiveAt?.toISOString() ?? null,
    }, tx);
    return updated;
  });
};

export const retireDocument = async (id, actor) => {
  assertRole(actor, ["SUPER_ADMIN"], "Only a super administrator can withdraw published legal documents");
  return prisma.$transaction(async (tx) => {
    const existing = await db.findLegalDocumentById(id, tx);
    if (!existing) throw new NotFoundError("Legal document not found");
    if (existing.status !== "PUBLISHED") {
      throw new ConflictError("Only a published legal document can be retired");
    }

    const retiredAt = new Date();
    const updated = await db.updateLegalDocument(id, { status: "RETIRED", retiredAt }, tx);
    await audit(actor, "LEGAL_DOCUMENT_RETIRED", id, {
      documentType: updated.documentType,
      version: updated.version,
      contentHash: updated.contentHash,
    }, tx);
    return updated;
  });
};

export const getRegistrationDocuments = async () => {
  const rows = await db.listEffectivePublishedDocuments(registrationDocumentTypes);
  const current = new Map();
  for (const document of rows) {
    if (!current.has(document.documentType)) current.set(document.documentType, document);
  }
  const documents = registrationDocumentTypes
    .map((type) => current.get(type))
    .filter(Boolean);
  const availableTypes = new Set(documents.map((document) => document.documentType));
  const requiredTypes = ["PRIVACY_NOTICE", "STUDENT_TERMS"];
  const conditionalRequiredTypes = ["GUARDIAN_AUTHORIZATION"];
  return {
    documents,
    requiredTypes,
    conditionalRequiredTypes,
    missingTypes: requiredTypes.filter((type) => !availableTypes.has(type)),
    conditionalMissingTypes: conditionalRequiredTypes.filter((type) => !availableTypes.has(type)),
  };
};

export const getCurrentRegistrationDocument = async (documentType) => {
  if (!registrationDocumentTypes.includes(documentType)) {
    throw new BadRequestError("Unsupported registration legal document type");
  }
  const result = await getRegistrationDocuments();
  const document = result.documents.find((item) => item.documentType === documentType);
  if (!document) throw new NotFoundError(
    "The requested legal document is not currently published",
    [{ code: "LEGAL_DOCUMENT_UNAVAILABLE", documentType }],
  );
  return document;
};


const allLegalDocumentTypes = [
  "PRIVACY_NOTICE",
  "STUDENT_TERMS",
  "WEBSITE_TERMS",
  "REFUND_POLICY",
  "COPYRIGHT_POLICY",
  "COOKIE_NOTICE",
  "MEDIA_RELEASE",
  "MARKETING_NOTICE",
  "GUARDIAN_AUTHORIZATION",
];

export const getAdminDocumentHistory = async (id) => {
  const document = await db.findLegalDocumentById(id);
  if (!document) throw new NotFoundError("Legal document not found");
  return db.listLegalDocumentAuditHistory(id);
};

export const getPublicDocument = async (documentType) => {
  if (!allLegalDocumentTypes.includes(documentType)) {
    throw new BadRequestError("Unsupported legal document type");
  }
  const documents = await db.listEffectivePublishedDocuments([documentType]);
  const document = documents[0];
  if (!document) throw new NotFoundError(
    "This legal document is not currently published",
    [{ code: "LEGAL_DOCUMENT_UNAVAILABLE", documentType }],
  );
  return document;
};
