import express from "express";
import * as controller from "./legalDocument.controller.js";
import {
  createLegalDocumentDraftSchema,
  legalDocumentIdSchema,
  updateLegalDocumentDraftSchema,
  legalDocumentTypeParamsSchema,
  legalDocumentApprovalSchema,
  legalDocumentChangesSchema,
} from "./legalDocument.validation.js";
import { authMiddleware } from "../../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../../middlewares/roleMiddleware.js";
import { validateBody, validateParams } from "../../../middlewares/validateMiddleware.js";

const router = express.Router();
const admin = [authMiddleware, roleMiddleware("ADMIN", "SUPER_ADMIN")];

router.get("/registration", controller.getRegistrationDocuments);
router.get("/public/:documentType", validateParams(legalDocumentTypeParamsSchema), controller.getPublicDocument);

router.get("/admin", ...admin, controller.listAdminDocuments);
router.post("/admin", ...admin, validateBody(createLegalDocumentDraftSchema), controller.createDraft);
router.patch("/admin/:id", ...admin, validateParams(legalDocumentIdSchema), validateBody(updateLegalDocumentDraftSchema), controller.updateDraft);
router.post("/admin/:id/submit-for-review", ...admin, validateParams(legalDocumentIdSchema), controller.submitForReview);
router.post("/admin/:id/request-changes", authMiddleware, roleMiddleware("SUPER_ADMIN"), validateParams(legalDocumentIdSchema), validateBody(legalDocumentChangesSchema), controller.requestChanges);
router.post("/admin/:id/approve", authMiddleware, roleMiddleware("SUPER_ADMIN"), validateParams(legalDocumentIdSchema), validateBody(legalDocumentApprovalSchema), controller.approveDocument);
router.post("/admin/:id/publish", authMiddleware, roleMiddleware("SUPER_ADMIN"), validateParams(legalDocumentIdSchema), controller.publishDocument);
router.post("/admin/:id/retire", authMiddleware, roleMiddleware("SUPER_ADMIN"), validateParams(legalDocumentIdSchema), controller.retireDocument);
router.get("/admin/:id/history", ...admin, validateParams(legalDocumentIdSchema), controller.getDocumentHistory);

export default router;
