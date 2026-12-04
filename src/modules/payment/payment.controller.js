import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as paymentService from "./payment.service.js";

export const initializePayment = asyncWrapper(async (req, res) => {
  const result = await paymentService.initializePayment(req.validated.body);
  return res.status(201).json({
    success: true,
    message: result.guardianVerificationRequired
      ? "Guardian verification is required before payment can continue"
      : "Payment initialized successfully",
    data: result,
  });
});

export const initializeWorkshopPayment = asyncWrapper(async (req, res) => {
  const result = await paymentService.initializeWorkshopPayment(req.validated.body);
  return res.status(201).json({
    success: true,
    message: "Workshop payment initialized successfully",
    data: result,
  });
});

export const verifyPayment = asyncWrapper(async (req, res) => {
  const result = await paymentService.verifyPayment(req.validated.params.reference);
  return res.status(200).json({
    success: true,
    message: result.status === "SUCCESS"
      ? "Payment verified successfully"
      : "Payment status retrieved",
    data: result,
  });
});

export const verifyGuestWorkshopPayment = asyncWrapper(async (req, res) => {
  const result = await paymentService.verifyGuestWorkshopPayment(req.validated.body);
  return res.status(200).json({
    success: true,
    message: result.status === "SUCCESS" ? "Workshop payment verified successfully" : "Workshop payment status retrieved",
    data: result,
  });
});


export const verifyAdminCommercePayment = asyncWrapper(async (req, res) => {
  const result = await paymentService.verifyAdminCommercePayment(req.validated.params.reference);
  return res.status(200).json({
    success: true,
    message: result.status === "SUCCESS"
      ? "Payment verified successfully"
      : "Payment status retrieved",
    data: result,
  });
});
