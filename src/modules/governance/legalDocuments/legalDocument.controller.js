import { asyncWrapper } from "../../../lib/asyncWrapper.js";
import * as service from "./legalDocument.service.js";

const ok = (res, message, data) =>
  res.status(200).json({ success: true, message, data });

export const listAdminDocuments = asyncWrapper(async (_req, res) =>
  ok(res, "Legal documents retrieved", await service.listAdminDocuments()),
);

export const getRegistrationDocuments = asyncWrapper(async (_req, res) =>
  ok(res, "Current registration legal documents retrieved", await service.getRegistrationDocuments()),
);

export const createDraft = asyncWrapper(async (req, res) =>
  res.status(201).json({
    success: true,
    message: "Legal document draft created",
    data: await service.createDraft(req.validated.body, req.user),
  }),
);

export const updateDraft = asyncWrapper(async (req, res) =>
  ok(
    res,
    "Legal document draft updated",
    await service.updateDraft(req.validated.params.id, req.validated.body, req.user),
  ),
);

export const submitForReview = asyncWrapper(async (req, res) =>
  ok(res, "Legal document submitted for review", await service.submitForReview(req.validated.params.id, req.user)),
);

export const requestChanges = asyncWrapper(async (req, res) =>
  ok(res, "Legal document returned for changes", await service.requestChanges(
    req.validated.params.id,
    req.validated.body.reason,
    req.user,
  )),
);

export const approveDocument = asyncWrapper(async (req, res) =>
  ok(res, "Legal document approved", await service.approveDocument(
    req.validated.params.id,
    req.validated.body,
    req.user,
  )),
);

export const getDocumentHistory = asyncWrapper(async (req, res) =>
  ok(res, "Legal document audit history retrieved", await service.getAdminDocumentHistory(req.validated.params.id)),
);

export const publishDocument = asyncWrapper(async (req, res) =>
  ok(
    res,
    "Legal document published",
    await service.publishDocument(req.validated.params.id, req.user),
  ),
);

export const retireDocument = asyncWrapper(async (req, res) =>
  ok(
    res,
    "Legal document retired",
    await service.retireDocument(req.validated.params.id, req.user),
  ),
);


export const getPublicDocument = async (req, res) =>
  ok(res, "Legal document retrieved", await service.getPublicDocument(req.validated.params.documentType));
