-- AlterTable
ALTER TABLE "InvoiceItem" ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'PCS',
ADD COLUMN     "unitFactor" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "caseUnit" TEXT,
ADD COLUMN     "code" TEXT,
ALTER COLUMN "gstRate" SET DEFAULT 5;

-- CreateIndex
CREATE UNIQUE INDEX "Product_businessId_code_key" ON "Product"("businessId", "code");

