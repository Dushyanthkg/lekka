import "server-only";
import { db } from "@/lib/db";

/** Balance per party: >0 they owe us, <0 we owe them. */
export async function partyBalances(businessId: string) {
  const rows = await db.ledgerEntry.groupBy({
    by: ["partyId"],
    where: { businessId },
    _sum: { debit: true, credit: true },
  });
  return new Map(rows.map((r) => [r.partyId, (r._sum.debit ?? 0) - (r._sum.credit ?? 0)]));
}

export async function stockByProduct(businessId: string) {
  const rows = await db.batch.groupBy({
    by: ["productId"],
    where: { businessId },
    _sum: { qtyOnHand: true },
  });
  return new Map(rows.map((r) => [r.productId, r._sum.qtyOnHand ?? 0]));
}

export async function stockValue(businessId: string) {
  const [row] = await db.$queryRaw<{ value: bigint | null }[]>`
    SELECT SUM("qtyOnHand" * "purchasePrice")::bigint AS value
    FROM "Batch" WHERE "businessId" = ${businessId} AND "qtyOnHand" > 0`;
  return Number(row?.value ?? 0);
}

export function daysFromNow(n: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
}

export function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}
