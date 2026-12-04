import express from "express";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../middlewares/roleMiddleware.js";
import * as controller from "./paystackWebhookOperations.controller.js";

const router = express.Router();

router.get(
  "/admin/webhook-operations",
  authMiddleware,
  roleMiddleware("ADMIN", "SUPER_ADMIN"),
  controller.getAdminPaystackWebhookOperations,
);

export default router;
