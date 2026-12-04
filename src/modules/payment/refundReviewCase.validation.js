import { z } from "zod";

export const refundReviewCaseIdSchema = z.object({
  id: z.string().trim().min(1).max(191),
}).strict();

export const listRefundReviewCasesQuerySchema = z.object({
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
  reasonCode: z.string().trim().min(1).max(80).optional(),
  paymentId: z.string().trim().min(1).max(191).optional(),
  assignedAdminId: z.string().trim().min(1).max(191).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export const updateRefundReviewCaseSchema = z.object({
  status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"]).optional(),
  assignedAdminId: z.string().trim().min(1).max(191).nullable().optional(),
  resolution: z.string().trim().min(3).max(5000).optional(),
  reason: z.string().trim().min(3).max(2000),
}).strict().superRefine((value, context) => {
  if (["RESOLVED", "DISMISSED"].includes(value.status) && !value.resolution) {
    context.addIssue({
      code: "custom",
      path: ["resolution"],
      message: "A resolution note is required",
    });
  }
});
