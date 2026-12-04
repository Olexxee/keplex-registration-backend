import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as service from "./refundReviewCase.service.js";

export const listAdminRefundReviewCases = asyncWrapper(async (req, res) => {
  const result = await service.listAdminRefundReviewCases(req.validated.query);
  return res.status(200).json({
    success: true,
    data: result.cases,
    pagination: result.pagination,
  });
});

export const getAdminRefundReviewCase = asyncWrapper(async (req, res) => {
  const result = await service.getAdminRefundReviewCase(req.validated.params.id);
  return res.status(200).json({ success: true, data: result });
});

export const updateAdminRefundReviewCase = asyncWrapper(async (req, res) => {
  const result = await service.updateAdminRefundReviewCase(
    req.validated.params.id,
    req.validated.body,
    req.user,
  );
  return res.status(200).json({
    success: true,
    message: "Refund review case updated",
    data: result,
  });
});

export const listActiveRefundReviewAssignees = asyncWrapper(async (_req, res) => {
  const result = await service.listActiveRefundReviewAssignees();
  return res.status(200).json({ success: true, data: result });
});
