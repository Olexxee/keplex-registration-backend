-- Refund outcomes are distinct from transaction reversals. A refund must not
-- trigger the existing reversal workflow that changes registration or fulfilment.
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';
