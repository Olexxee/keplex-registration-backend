import express from "express";
import * as controller from "./payment.controller.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../middlewares/roleMiddleware.js";
import { handlePaystackWebhook } from "./payment.webhook.js";
import {
  validateBody,
  validateParams,
} from "../../middlewares/validateMiddleware.js";
import {
  initializePaymentSchema,
  paymentReferenceSchema,
  initializeWorkshopPaymentSchema,
  verifyGuestWorkshopPaymentSchema,
} from "./payment.validation.js";



const paymentRouter = express.Router();

paymentRouter.post("/webhook", handlePaystackWebhook);

paymentRouter.post(
  "/admin/verify/:reference",
  authMiddleware,
  roleMiddleware("ADMIN", "SUPER_ADMIN"),
  validateParams(paymentReferenceSchema),
  controller.verifyAdminCommercePayment,
);

paymentRouter.post(
  "/workshops/initialize",
  validateBody(initializeWorkshopPaymentSchema),
  controller.initializeWorkshopPayment,
);

paymentRouter.post(
  "/workshops/verify",
  validateBody(verifyGuestWorkshopPaymentSchema),
  controller.verifyGuestWorkshopPayment,
);

paymentRouter.post(
  "/initialize",
  validateBody(initializePaymentSchema),
  controller.initializePayment,
);

paymentRouter.get(
  "/verify/:reference",
  validateParams(paymentReferenceSchema),
  controller.verifyPayment,
);

export default paymentRouter;
