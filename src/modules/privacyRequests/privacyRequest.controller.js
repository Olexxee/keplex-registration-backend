import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as service from "./privacyRequest.service.js";

export const submitPrivacyRequest = asyncWrapper(async (req, res) => {
  const result = await service.submitPrivacyRequest(req.validated.body);
  return res.status(201).json({
    success: true,
    message: "Your privacy request has been received. Keep the reference number for follow-up.",
    data: result,
  });
});

export const listAdminPrivacyRequests = asyncWrapper(async (req, res) => {
  const result = await service.listAdminPrivacyRequests(req.validated.query);
  return res.status(200).json({
    success: true,
    data: result.requests,
    pagination: result.pagination,
  });
});

export const getAdminPrivacyRequest = asyncWrapper(async (req, res) => {
  const result = await service.getAdminPrivacyRequest(req.validated.params.id);
  return res.status(200).json({ success: true, data: result });
});

export const updateAdminPrivacyRequest = asyncWrapper(async (req, res) => {
  const result = await service.updateAdminPrivacyRequest(
    req.validated.params.id,
    req.validated.body,
    req.user,
  );
  return res.status(200).json({
    success: true,
    message: "Privacy request updated",
    data: result,
  });
});
