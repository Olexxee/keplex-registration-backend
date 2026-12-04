import * as webhookDb from "./paystackWebhookOperations.db.js";

export const getPaystackWebhookOperationalSummary = () =>
  webhookDb.getPaystackWebhookOperationsSnapshot();
