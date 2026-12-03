import express from "express";
import * as controller from "./legalDocument.controller.js";
import {
  createLegalDocumentDraftSchema,
  legalDocumentIdSchema,
  updateLegalDocumentDraftSchema,\n  legalDocumentTypeParamsSchema,
} from "./legalDocument.validation.js";
import { authMiddleware } from "../../../middlewares/authMiddleware.js";
import { roleMiddleware } from "../../../middlewares/roleMiddleware.js";
import { validateBody, validateParams } from "../../../middlewares/validateMiddleware.js";

const router = express.Router();
const admin = [authMiddleware, roleMiddleware("ADMIN", "SUPER_ADMIN")];

router.get("/registration", controller.getRegistrationDocuments);\nrouter.get("/public/:documentType", validateParams(legalDocumentTypeParamsSchema), controller.getPublicDocument);

router.get("/admin", ...admin, controller.listAdminDocuments);
router.post("/admin", ...admin, validateBody(createLegalDocumentDraftSchema), controller.createDraft);
router.patch("/admin/:id", ...admin, validateParams(legalDocumentIdSchema), validateBody(updateLegalDocumentDraftSchema), controller.updateDraft);
router.post("/admin/:id/publish", ...admin, validateParams(legalDocumentIdSchema), controller.publishDocument);
router.post("/admin/:id/retire", ...admin, validateParams(legalDocumentIdSchema), controller.retireDocument);

export default router;
