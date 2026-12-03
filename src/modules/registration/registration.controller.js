import { asyncWrapper } from "../../lib/asyncWrapper.js";
import * as registrationService from "./registration.service.js";

export const createRegistration = asyncWrapper(async (req, res) => {
  const result = await registrationService.prepareRegistration(req.validated.body);
  return res.status(201).json({
    success: true,
    message: result.guardianVerificationRequired
      ? "Guardian verification is required before payment can continue"
      : "Registration prepared successfully",
    data: result,
  });
});

export const getRegistration = asyncWrapper(async (req, res) => {
  const registration = await registrationService.getRegistrationById(req.validated.params.id);
  return res.status(200).json({ success: true, data: registration });
});

export const getRegistrationByReference = asyncWrapper(async (req, res) => {
  const registration = await registrationService.getRegistrationByPaymentReference(req.validated.params.reference);
  return res.status(200).json({ success: true, data: registration });
});

export const listRegistrations = asyncWrapper(async (req, res) => {
  const result = await registrationService.listRegistrations(req.validated.query);
  return res.status(200).json({
    success: true,
    data: result.registrations,
    pagination: result.pagination,
  });
});

export const cancelRegistration = asyncWrapper(async (req, res) => {
  const result = await registrationService.cancelRegistration(req.validated.params.id);
  return res.status(200).json({
    success: true,
    message: result.paymentReconciliationRequired
      ? "Registration cancelled. One or more Paystack payment attempts remain pending and may still complete; reconcile them before taking further payment action."
      : "Registration cancelled successfully",
    paymentReconciliationRequired: result.paymentReconciliationRequired,
    unresolvedPaymentCount: result.unresolvedPaymentCount,
    data: result.registration,
  });
});

export const getGuardianAuthorizationDocument = asyncWrapper(async (_req, res) => {
  const document = await registrationService.getGuardianAuthorizationDocument();
  return res.status(200).json({ success: true, data: document });
});

export const verifyGuardianAuthorization = asyncWrapper(async (req, res) => {
  const result = await registrationService.verifyGuardianAuthorization(req.validated.body);
  return res.status(200).json({
    success: true,
    message: "Guardian authorization verified successfully",
    data: result,
  });
});
