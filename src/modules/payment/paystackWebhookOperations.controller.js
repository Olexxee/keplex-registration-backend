import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as service from "./paystackWebhookOperations.service.js";

export const getAdminPaystackWebhookOperations = asyncWrapper(async (_req, res) => {
  const data = await service.getPaystackWebhookOperationalSummary();
  return res.status(200).json({ success: true, data });
});
