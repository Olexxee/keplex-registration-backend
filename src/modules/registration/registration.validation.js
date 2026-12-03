import { z } from "zod";

export const createRegistrationSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Enter a valid email address").max(254),
  trainingProgramId: z.string().trim().min(1, "Training program is required"),
  ageBand: z.enum(["UNDER_13", "AGE_13_TO_17", "AGE_18_PLUS"]),
  ageDeclaredBy: z.enum(["STUDENT", "PARENT_OR_GUARDIAN"]).default("STUDENT"),
  privacyNoticeDocumentId: z.string().trim().min(1).optional(),
  studentTermsDocumentId: z.string().trim().min(1).optional(),
  privacyNoticeAcknowledged: z.literal(true).optional(),
  studentTermsAccepted: z.literal(true).optional(),
  guardian: z.object({
    fullName: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(254),
    relationship: z.enum(["PARENT", "LEGAL_GUARDIAN", "OTHER_AUTHORIZED_CARER"]),
  }).optional(),
}).superRefine((value, context) => {
  const minor = value.ageBand === "UNDER_13" || value.ageBand === "AGE_13_TO_17";
  if (minor && !value.guardian) {
    context.addIssue({
      code: "custom",
      path: ["guardian"],
      message: "Guardian name, email and relationship are required for students under 18",
    });
  }
  if (!minor && value.guardian) {
    context.addIssue({
      code: "custom",
      path: ["guardian"],
      message: "Guardian details must only be supplied for students under 18",
    });
  }
  if (!minor && (
    !value.privacyNoticeDocumentId ||
    !value.studentTermsDocumentId ||
    value.privacyNoticeAcknowledged !== true ||
    value.studentTermsAccepted !== true
  )) {
    context.addIssue({
      code: "custom",
      path: ["privacyNoticeAcknowledged"],
      message: "Adults must review and accept the current Privacy Notice and Student Terms",
    });
  }
});

export const verifyGuardianAuthorizationSchema = z.object({
  verificationToken: z.string().regex(/^[a-f0-9]{64}$/i),
  code: z.string().regex(/^\d{6}$/),
  privacyNoticeDocumentId: z.string().trim().min(1),
  studentTermsDocumentId: z.string().trim().min(1),
  guardianAuthorizationDocumentId: z.string().trim().min(1),
  privacyNoticeAcknowledged: z.literal(true),
  studentTermsAccepted: z.literal(true),
  authorizationAccepted: z.literal(true),
}).strict();

export const registrationIdSchema = z.object({
  id: z.string().trim().min(1, "Registration ID is required"),
});

export const registrationReferenceSchema = z.object({
  reference: z
    .string()
    .trim()
    .min(1, "Payment reference is required")
    .max(100, "Invalid payment reference"),
});

export const listRegistrationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.enum(["PENDING", "PAID", "CANCELLED", "EXPIRED"]).optional(),

  trainingProgramId: z.string().trim().min(1).optional(),

  email: z.string().trim().email().optional(),
});
