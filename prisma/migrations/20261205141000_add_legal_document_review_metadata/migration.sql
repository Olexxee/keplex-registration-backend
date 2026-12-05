-- Phase 04.1b: approval workflow timestamps and database-enforced transitions.
ALTER TABLE "LegalDocument"
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "retiredAt" TIMESTAMP(3);

CREATE OR REPLACE FUNCTION "protect_published_legal_document"() RETURNS trigger AS $$
BEGIN
  IF OLD."status"::text = 'RETIRED' AND NEW."status"::text <> 'RETIRED' THEN
    RAISE EXCEPTION 'Retired legal documents cannot be reactivated';
  END IF;

  IF OLD."status"::text = 'DRAFT' AND NEW."status"::text NOT IN ('DRAFT', 'IN_REVIEW') THEN
    RAISE EXCEPTION 'Draft legal documents must enter review before approval or publication';
  END IF;

  IF OLD."status"::text = 'IN_REVIEW' AND NEW."status"::text NOT IN ('IN_REVIEW', 'DRAFT', 'APPROVED') THEN
    RAISE EXCEPTION 'Legal documents in review may only remain in review, return to draft, or be approved';
  END IF;

  IF OLD."status"::text = 'APPROVED' AND NEW."status"::text NOT IN ('APPROVED', 'PUBLISHED') THEN
    RAISE EXCEPTION 'Approved legal documents may only remain approved or be published';
  END IF;

  IF OLD."status"::text = 'PUBLISHED' AND NEW."status"::text NOT IN ('PUBLISHED', 'RETIRED') THEN
    RAISE EXCEPTION 'Published legal documents may only be retired';
  END IF;

  IF OLD."status"::text = 'DRAFT' AND NEW."status"::text = 'IN_REVIEW' AND NEW."submittedAt" IS NULL THEN
    RAISE EXCEPTION 'Review submission requires a submission timestamp';
  END IF;
  IF OLD."status"::text = 'IN_REVIEW' AND NEW."status"::text = 'DRAFT' AND NEW."reviewedAt" IS NULL THEN
    RAISE EXCEPTION 'Returning a document to draft requires a review timestamp';
  END IF;
  IF OLD."status"::text = 'IN_REVIEW' AND NEW."status"::text = 'APPROVED' AND
    (NEW."reviewedAt" IS NULL OR NEW."approvedAt" IS NULL) THEN
    RAISE EXCEPTION 'Approval requires review and approval timestamps';
  END IF;
  IF OLD."status"::text = 'APPROVED' AND NEW."status"::text = 'PUBLISHED' AND NEW."publishedAt" IS NULL THEN
    RAISE EXCEPTION 'Publication requires a publication timestamp';
  END IF;
  IF OLD."status"::text = 'PUBLISHED' AND NEW."status"::text = 'RETIRED' AND NEW."retiredAt" IS NULL THEN
    RAISE EXCEPTION 'Withdrawal requires a withdrawal timestamp';
  END IF;

  IF (OLD."status"::text <> 'DRAFT' OR NEW."status"::text <> OLD."status"::text) AND (
    NEW."documentType" IS DISTINCT FROM OLD."documentType" OR
    NEW."version" IS DISTINCT FROM OLD."version" OR
    NEW."title" IS DISTINCT FROM OLD."title" OR
    NEW."content" IS DISTINCT FROM OLD."content" OR
    NEW."contentHash" IS DISTINCT FROM OLD."contentHash"
  ) THEN
    RAISE EXCEPTION 'Legal-document content and identity are immutable after submission for review';
  END IF;

  IF NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt" AND NOT (
    OLD."status"::text = 'DRAFT' AND NEW."status"::text = 'IN_REVIEW' AND
    NEW."submittedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Submission timestamp may only be set when entering review';
  END IF;

  IF NEW."reviewedAt" IS DISTINCT FROM OLD."reviewedAt" AND NOT (
    OLD."status"::text = 'IN_REVIEW' AND NEW."status"::text IN ('DRAFT', 'APPROVED') AND
    NEW."reviewedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Review timestamp may only be set during a review decision';
  END IF;

  IF NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt" AND NOT (
    OLD."status"::text = 'IN_REVIEW' AND NEW."status"::text = 'APPROVED' AND
    OLD."approvedAt" IS NULL AND NEW."approvedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Approval timestamp may only be set when a document is approved';
  END IF;

  IF NEW."effectiveAt" IS DISTINCT FROM OLD."effectiveAt" AND NOT (
    OLD."status"::text = 'APPROVED' AND NEW."status"::text = 'PUBLISHED' AND
    OLD."effectiveAt" IS NULL AND NEW."effectiveAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A legal document effective date cannot be changed after review';
  END IF;

  IF NEW."publishedAt" IS DISTINCT FROM OLD."publishedAt" AND NOT (
    OLD."status"::text = 'APPROVED' AND NEW."status"::text = 'PUBLISHED' AND
    OLD."publishedAt" IS NULL AND NEW."publishedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Publication timestamp may only be set during publication';
  END IF;

  IF NEW."retiredAt" IS DISTINCT FROM OLD."retiredAt" AND NOT (
    OLD."status"::text = 'PUBLISHED' AND NEW."status"::text = 'RETIRED' AND
    OLD."retiredAt" IS NULL AND NEW."retiredAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Withdrawal timestamp may only be set during withdrawal';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- A new legal-document row must always begin as a non-public draft.
CREATE FUNCTION "require_legal_document_draft_on_insert"() RETURNS trigger AS $$
BEGIN
  IF NEW."status"::text <> 'DRAFT' THEN
    RAISE EXCEPTION 'Legal documents must be created as drafts and pass the approval workflow';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "LegalDocument_insert_as_draft"
BEFORE INSERT ON "LegalDocument"
FOR EACH ROW EXECUTE FUNCTION "require_legal_document_draft_on_insert"();
