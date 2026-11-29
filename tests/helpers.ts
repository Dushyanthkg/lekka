import { db } from "@/lib/db";
import type { Session } from "@/lib/session";
import { createPurchase, type PurchaseLine } from "@/lib/services/invoices";

let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

/** A fresh business with an owner, so every test is isolated from the others. */
export async function makeBusiness(stateCode = "29") {
  const business = await db.business.create({ data: { name: `Test ${uid()}`, stateCode } });
  const user = await db.user.create({ data: { name: "Owner", email: `owner-${uid()}@test.local`, passwordHash: "x" } });
  await db.membership.create({ data: { userId: user.id, businessId: business.id, role: "OWNER" } });
  const s: Session = { userId: user.id, businessId: business.id, role: "OWNER", name: "Owner" };

  const product = (data: Partial<{ name: string; gstRate: number; salePrice: number; unit: string; caseUnit: string; packSize: number }> = {}) =>
    db.product.create({
      data: { businessId: business.id, name: data.name ?? `Biscuit ${uid()}`, gstRate: 5, salePrice: 1000, unit: "PAC", ...data },
    });
  const party = (type: "CUSTOMER" | "SUPPLIER", data: Partial<{ stateCode: string; creditLimit: number }> = {}) =>
    db.party.create({ data: { businessId: business.id, name: `${type} ${uid()}`, type, stateCode, ...data } });

  /** Buy stock: one batch per call. Rate is paise per billed unit. */
  const buy = async (supplierId: string, line: Partial<PurchaseLine> & { productId: string; qty: number }) =>
    createPurchase(s, {
      partyId: supplierId,
      number: `BILL-${uid()}`,
      date: "2026-11-01",
      lines: [{ batchNo: `B${uid()}`, mrp: 1500, freeQty: 0, rate: 800, discountPct: 0, expiry: null, ...line }],
    });

  return { business, user, s, product, party, buy };
}

export async function stockOf(productId: string) {
  const r = await db.batch.aggregate({ where: { productId }, _sum: { qtyOnHand: true } });
  return r._sum.qtyOnHand ?? 0;
}

/** The core invariant: every batch's cached qty equals the sum of its movements. */
export async function cacheMismatches(businessId: string) {
  const rows = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM "Batch" b
    WHERE b."businessId" = ${businessId}
      AND b."qtyOnHand" <> COALESCE((SELECT SUM(m.qty) FROM "StockMovement" m WHERE m."batchId" = b.id), 0)`;
  return Number(rows[0].n);
}
