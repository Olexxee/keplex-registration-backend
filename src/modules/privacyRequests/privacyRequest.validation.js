import { z } from "zod";

const requestTypes = [
  "ACCESS",
  "CORRECTION",
  "ERASURE",
  "RESTRICTION",
  "OBJECTION",
  "PORTABILITY",
  "CONSENT_WITHDRAWAL",
  "COMPLAINT",
] as const;

const requesterTypes = ["STUDENT", "GUARDIAN", "FORMER_STUDENT", "OTHER"] as const;

export const submitPrivacyRequestSchema = z.object({
  requestType: z.enum(requestTypes),
  requesterType: z.enum(requesterTypes),
  requesterName: z.string().trim().min(2).max(160),
  requesterEmail: z.string().trim().email().max(254),
  details: z.string().trim().max(5000).optional(),
}).strict();

export const listPrivacyRequestsQuerySchema = z.object({
  status: z.enum([
    "RECEIVED",
    "IDENTITY_CHECK",
    "IN_REVIEW",
    "AWAITING_INFORMATION",
    "APPROVED",
    "PARTIALLY_APPROVED",
    "REJECTED",
    "COMPLETED",
  ]).optional(),
  requestType: z.enum(requestTypes).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export const privacyRequestIdSchema = z.object({
  id: z.string().trim().min(1),
});

export const updatePrivacyRequestSchema = z.object({
  status: z.enum([
    "RECEIVED",
    "IDENTITY_CHECK",
    "IN_REVIEW",
    "AWAITING_INFORMATION",
    "APPROVED",
    "PARTIALLY_APPROVED",
    "REJECTED",
    "COMPLETED",
  ]).optional(),
  assignedAdminId: z.string().trim().min(1).nullable().optional(),
  registrationId: z.string().trim().min(1).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  verifyIdentity: z.boolean().optional(),
  identityVerificationMethod: z.enum([
    "EMAIL_REPLY",
    "KNOWN_ACCOUNT_CHANNEL",
    "MANUAL_DOCUMENT_REVIEW",
    "GUARDIAN_AUTHORITY_CHECK",
    "OTHER",
  ]).optional(),
  identityVerificationNote: z.string().trim().max(2000).optional(),
  resolutionSummary: z.string().trim().max(5000).optional(),
  decisionReason: z.string().trim().max(5000).optional(),
}).strict().superRefine((value, context) => {
  if (value.verifyIdentity === true && !value.identityVerificationMethod) {
    context.addIssue({
      code: "custom",
      path: ["identityVerificationMethod"],
      message: "Select how the requester identity or authority was verified",
    });
  }
});
