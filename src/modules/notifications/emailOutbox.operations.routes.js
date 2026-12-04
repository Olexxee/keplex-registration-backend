import express from "express";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../middlewares/roleMiddleware.js";
import * as controller from "./emailOutbox.operations.controller.js";

const router = express.Router();
const admin = [authMiddleware, roleMiddleware("ADMIN", "SUPER_ADMIN")];

router.get("/admin/email-outbox/summary", ...admin, controller.getAdminEmailOutboxSummary);

export default router;
