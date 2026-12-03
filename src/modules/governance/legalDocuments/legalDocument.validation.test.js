import test from "node:test";
import assert from "node:assert/strict";
import {
  createLegalDocumentDraftSchema,
  updateLegalDocumentDraftSchema,
} from "./legalDocument.validation.js";

const base = {
  documentType: "PRIVACY_NOTICE",
  version: "1.0.0",
  title: "KPX Academy Privacy Notice",
  content: "This is a sufficiently detailed draft legal notice. ".repeat(4),
};

test("legal document drafts require a supported type, version, title and substantive content", () => {
  assert.equal(createLegalDocumentDraftSchema.safeParse(base).success, true);
  assert.equal(createLegalDocumentDraftSchema.safeParse({ ...base, documentType: "UNKNOWN" }).success, false);
  assert.equal(createLegalDocumentDraftSchema.safeParse({ ...base, content: "too short" }).success, false);
  assert.equal(createLegalDocumentDraftSchema.safeParse({ ...base, version: "bad version" }).success, false);
});

test("draft updates allow content fields but reject type/version changes and unknown fields", () => {
  assert.equal(updateLegalDocumentDraftSchema.safeParse({ content: "Updated legal content. ".repeat(6) }).success, true);
  assert.equal(updateLegalDocumentDraftSchema.safeParse({ version: "2.0" }).success, false);
  assert.equal(updateLegalDocumentDraftSchema.safeParse({ status: "PUBLISHED" }).success, false);
});
