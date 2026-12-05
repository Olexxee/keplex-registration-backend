-- Phase 04.1a: add explicit review and approval states.
-- Keep this enum change in its own migration so PostgreSQL commits the new
-- enum labels before later migrations reference them.
ALTER TYPE "LegalDocumentStatus" ADD VALUE 'IN_REVIEW';
ALTER TYPE "LegalDocumentStatus" ADD VALUE 'APPROVED';
