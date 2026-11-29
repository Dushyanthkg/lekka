-- AlterEnum
ALTER TYPE "InvoiceKind" ADD VALUE 'SALE_RETURN';

-- AlterEnum
ALTER TYPE "LedgerType" ADD VALUE 'SALE_RETURN';

-- AlterEnum
ALTER TYPE "StockMoveType" ADD VALUE 'RETURN_IN';

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "bankAccount" TEXT,
ADD COLUMN     "bankIfsc" TEXT,
ADD COLUMN     "bankName" TEXT,
ADD COLUMN     "creditNotePrefix" TEXT NOT NULL DEFAULT 'CN-',
ADD COLUMN     "email" TEXT,
ADD COLUMN     "invoicePrefix" TEXT NOT NULL DEFAULT 'INV-',
ADD COLUMN     "invoiceTerms" TEXT,
ADD COLUMN     "nextReturnNo" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "upiId" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "returnOfId" TEXT;

-- AlterTable
ALTER TABLE "InvoiceItem" ADD COLUMN     "returnOfItemId" TEXT;

-- CreateTable
CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invite_tokenHash_key" ON "Invite"("tokenHash");

-- CreateIndex
CREATE INDEX "Invite_businessId_email_idx" ON "Invite"("businessId", "email");

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_returnOfId_fkey" FOREIGN KEY ("returnOfId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

