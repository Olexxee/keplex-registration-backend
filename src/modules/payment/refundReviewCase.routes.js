import express from "express";
import * as controller from "./refundReviewCase.controller.js";
import {
  listRefundReviewCasesQuerySchema,
  refundReviewCaseIdSchema,
  updateRefundReviewCaseSchema,
} from "./refundReviewCase.validation.js";
import { authMiddleware } from "../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../middlewares/roleMiddleware.js";
import { validateBody, validateParams, validateQuery } from "../../middlewares/validateMiddleware.js";

const router = express.Router();
const admin = [authMiddleware, roleMiddleware("ADMIN", "SUPER_ADMIN")];

router.get("/admin", ...admin, validateQuery(listRefundReviewCasesQuerySchema), controller.listAdminRefundReviewCases);
router.get("/admin/assignees", ...admin, controller.listActiveRefundReviewAssignees);
router.get("/admin/:id", ...admin, validateParams(refundReviewCaseIdSchema), controller.getAdminRefundReviewCase);
router.patch("/admin/:id", ...admin, validateParams(refundReviewCaseIdSchema), validateBody(updateRefundReviewCaseSchema), controller.updateAdminRefundReviewCase);

export default router;
