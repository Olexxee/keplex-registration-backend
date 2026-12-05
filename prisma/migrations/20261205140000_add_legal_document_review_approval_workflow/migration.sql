-- Phase 04.1: explicit review, approval and publication workflow.
-- Existing DRAFT/PUBLISHED/RETIRED rows retain their current state.
ALTER TYPE "LegalDocumentStatus" ADD VALUE 'IN_REVIEW';
ALTER TYPE "LegalDocumentStatus" ADD VALUE 'APPROVED';

ALTER TABLE "LegalDocument"
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "retiredAt" TIMESTAMP(3);

-- Replace the earlier permissive state guard with an explicit transition graph.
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

  IF OLD."status"::text <> 'DRAFT' AND (
    NEW."documentType" IS DISTINCT FROM OLD."documentType" OR
    NEW."version" IS DISTINCT FROM OLD."version" OR
    NEW."title" IS DISTINCT FROM OLD."title" OR
    NEW."content" IS DISTINCT FROM OLD."content" OR
    NEW."contentHash" IS DISTINCT FROM OLD."contentHash" OR
    NEW."effectiveAt" IS DISTINCT FROM OLD."effectiveAt" OR
    NEW."publishedAt" IS DISTINCT FROM OLD."publishedAt"
  ) THEN
    RAISE EXCEPTION 'Legal-document content and identity are immutable after submission for review';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
