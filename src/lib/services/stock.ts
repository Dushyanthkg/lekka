import "server-only";
import type { AdjustmentReason } from "@prisma/client";
import { db } from "@/lib/db";
import type { Session } from "@/lib/session";
import { BusinessError } from "./invoices";


/**
 * Set a batch's stock to what was physically counted. Adds an ADJUSTMENT movement
 * for the difference — the original entries stay untouched.
 */
export async function adjustStock(
  s: Session,
  input: { batchId: string; countedQty: number; reason: AdjustmentReason; note?: string },
) {
  if (!Number.isInteger(input.countedQty) || input.countedQty < 0)
    throw new BusinessError("Counted quantity must be 0 or more.");

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Batch" WHERE id = ${input.batchId} AND "businessId" = ${s.businessId} FOR UPDATE`;
    const batch = await tx.batch.findFirst({ where: { id: input.batchId, businessId: s.businessId } });
    if (!batch) throw new BusinessError("Batch not found.");

    const diff = input.countedQty - batch.qtyOnHand;
    if (diff === 0) throw new BusinessError("Counted quantity is the same as the system stock — nothing to adjust.");

    await tx.batch.update({ where: { id: batch.id }, data: { qtyOnHand: input.countedQty } });
    return tx.stockMovement.create({
      data: {
        businessId: s.businessId,
        productId: batch.productId,
        batchId: batch.id,
        qty: diff,
        type: "ADJUSTMENT",
        reason: input.reason,
        note: input.note?.trim() || null,
        createdById: s.userId,
      },
    });
  });
}
