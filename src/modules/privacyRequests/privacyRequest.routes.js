import express from "express";
import * as controller from "./privacyRequest.controller.js";
import {
  listPrivacyRequestsQuerySchema,
  privacyRequestIdSchema,
  submitPrivacyRequestSchema,
  updatePrivacyRequestSchema,
} from "./privacyRequest.validation.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../middlewares/roleMiddleware.js";
import { validateBody, validateParams, validateQuery } from "../../middlewares/validateMiddleware.js";
import { privacyRequestRateLimiter } from "../../middlewares/rateLimitMiddleware.js";

const router = express.Router();
const admin = [authMiddleware, roleMiddleware("ADMIN", "SUPER_ADMIN")];

router.post("/", privacyRequestRateLimiter, validateBody(submitPrivacyRequestSchema), controller.submitPrivacyRequest);
router.get("/admin", ...admin, validateQuery(listPrivacyRequestsQuerySchema), controller.listAdminPrivacyRequests);
router.get("/admin/:id", ...admin, validateParams(privacyRequestIdSchema), controller.getAdminPrivacyRequest);
router.patch("/admin/:id", ...admin, validateParams(privacyRequestIdSchema), validateBody(updatePrivacyRequestSchema), controller.updateAdminPrivacyRequest);

export default router;
