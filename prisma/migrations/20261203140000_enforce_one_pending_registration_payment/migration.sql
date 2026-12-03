-- Prevent more than one outstanding registration checkout from being created concurrently.
-- Do not silently choose or delete duplicate legacy payments: stop deployment and require review.
DO $$
BEGIN
  IF EXISTS (
    SELECT "registrationId"
    FROM "Payment"
    WHERE "registrationId" IS NOT NULL
      AND "status" = 'PENDING'::"PaymentStatus"
    GROUP BY "registrationId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate pending registration payments exist; reconcile them before applying this migration';
  END IF;
END $$;

CREATE UNIQUE INDEX "Payment_one_pending_registration_idx"
ON "Payment"("registrationId")
WHERE "registrationId" IS NOT NULL
  AND "status" = 'PENDING'::"PaymentStatus";
