import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as service from "./emailOutbox.operations.service.js";

export const getAdminEmailOutboxSummary = asyncWrapper(async (_req, res) => {
  const data = await service.getEmailOutboxOperationalSummary();
  return res.json({ success: true, data });
});
