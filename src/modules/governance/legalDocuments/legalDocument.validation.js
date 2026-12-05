import { z } from "zod";

export const legalDocumentIdSchema = z.object({
  id: z.string().trim().min(1),
});

export const createLegalDocumentDraftSchema = z.object({
  documentType: z.enum([
    "PRIVACY_NOTICE",
    "STUDENT_TERMS",
    "WEBSITE_TERMS",
    "REFUND_POLICY",
    "COPYRIGHT_POLICY",
    "COOKIE_NOTICE",
    "MEDIA_RELEASE",
    "MARKETING_NOTICE",
    "GUARDIAN_AUTHORIZATION",
  ]),
  version: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(100).max(200000),
  effectiveAt: z.coerce.date().optional(),
}).strict();

export const updateLegalDocumentDraftSchema = createLegalDocumentDraftSchema
  .omit({ documentType: true, version: true })
  .partial()
  .strict();


export const legalDocumentApprovalSchema = z.object({
  legalCounselReviewConfirmed: z.literal(true),
  privacyReviewConfirmed: z.literal(true),
  academyFactsVerified: z.literal(true),
  approvalReference: z.string().trim().min(3).max(120),
}).strict();

export const legalDocumentChangesSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
}).strict();

export const legalDocumentTypeParamsSchema = z.object({
  documentType: z.enum([
    "PRIVACY_NOTICE",
    "STUDENT_TERMS",
    "WEBSITE_TERMS",
    "REFUND_POLICY",
    "COPYRIGHT_POLICY",
    "COOKIE_NOTICE",
    "MEDIA_RELEASE",
    "MARKETING_NOTICE",
    "GUARDIAN_AUTHORIZATION",
  ]),
});
