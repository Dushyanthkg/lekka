-- CreateEnum
CREATE TYPE "AdjustmentReason" AS ENUM ('COUNT_CORRECTION', 'DAMAGED', 'EXPIRED', 'THEFT', 'FOUND', 'OTHER');

-- CreateEnum
CREATE TYPE "DocStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- AlterEnum
ALTER TYPE "LedgerType" ADD VALUE 'CANCELLATION';

-- AlterEnum
ALTER TYPE "StockMoveType" ADD VALUE 'CANCELLATION';

-- DropIndex
DROP INDEX "Invoice_businessId_kind_partyId_number_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT,
ADD COLUMN     "status" "DocStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "createdById" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT,
ADD COLUMN     "status" "DocStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "reason" "AdjustmentReason";

-- CreateIndex
CREATE INDEX "Invoice_businessId_kind_partyId_number_idx" ON "Invoice"("businessId", "kind", "partyId", "number");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_type_createdAt_idx" ON "StockMovement"("businessId", "type", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
