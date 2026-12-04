import { z } from "zod";
import { createRegistrationSchema } from "../registration/registration.validation.js";

export const initializePaymentSchema = createRegistrationSchema;

export const paymentReferenceSchema = z.object({
  reference: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9.=-]+$/),
});

export const initializeWorkshopPaymentSchema = z.object({
  reference: z.string().trim().min(1).max(100).regex(/^[A-Z0-9-]+$/),
  token: z.string().regex(/^[a-f0-9]{64}$/i),
}).strict();

export const verifyGuestWorkshopPaymentSchema = z.object({
  bookingReference: z.string().trim().min(1).max(100).regex(/^[A-Z0-9-]+$/),
  token: z.string().regex(/^[a-f0-9]{64}$/i),
  paymentReference: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9.=-]+$/),
}).strict();
