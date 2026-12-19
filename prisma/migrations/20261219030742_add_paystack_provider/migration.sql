BEGIN;

-- Delete all historical Bachs orders.
-- Related OrderItem and EmailOutbox records are deleted by CASCADE.
DELETE FROM "Order"
WHERE "paymentProvider"::text = 'BACHS';

-- Remove the old default before changing the enum type.
ALTER TABLE "Order"
ALTER COLUMN "paymentProvider" DROP DEFAULT;

-- Create a new enum containing only Paystack.
CREATE TYPE "PaymentProvider_new" AS ENUM ('PAYSTACK');

-- Convert the Order column to the new enum.
ALTER TABLE "Order"
ALTER COLUMN "paymentProvider"
TYPE "PaymentProvider_new"
USING ("paymentProvider"::text::"PaymentProvider_new");

-- Remove the old enum and rename the new one.
DROP TYPE "PaymentProvider";

ALTER TYPE "PaymentProvider_new"
RENAME TO "PaymentProvider";

-- Set Paystack as the default provider.
ALTER TABLE "Order"
ALTER COLUMN "paymentProvider"
SET DEFAULT 'PAYSTACK';

-- Remove the old Bachs checkout ID.
DROP INDEX IF EXISTS "Order_bachsCheckoutId_key";

ALTER TABLE "Order"
DROP COLUMN "bachsCheckoutId";

-- Add the Paystack transaction ID.
ALTER TABLE "Order"
ADD COLUMN "providerTransactionId" TEXT;

CREATE UNIQUE INDEX "Order_providerTransactionId_key"
ON "Order"("providerTransactionId");

COMMIT;