import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Session } from "@/lib/session";
import { BusinessError } from "./invoices";

type Tx = Prisma.TransactionClient;

export type ReturnCondition = "GOOD" | "DAMAGED" | "EXPIRED";

export type ReturnLine = {
  saleItemId: string;
  units: number; // in the product's base unit (e.g. packets), even if the sale line was in cartons
  condition: ReturnCondition;
};

/**
 * How much of each line of a sale can still be returned, and what has been credited so far.
 * Only ACTIVE credit notes count (a cancelled credit note gives the quantity back).
 */
export async function returnableLines(tx: Tx | typeof db, businessId: string, saleId: string) {
  const sale = await tx.invoice.findFirst({
    where: { id: saleId, businessId, kind: "SALE" },
    include: { items: { include: { product: { select: { name: true, unit: true } } } } },
  });
  if (!sale) throw new BusinessError("Sale not found.");
  const prior = await tx.invoiceItem.findMany({
    where: { returnOfItemId: { in: sale.items.map((i) => i.id) }, invoice: { status: "ACTIVE", kind: "SALE_RETURN" } },
    select: { returnOfItemId: true, qty: true, taxable: true, tax: true },
  });
  const lines = sale.items.map((it) => {
    const done = prior.filter((p) => p.returnOfItemId === it.id);
    const sold = (it.qty + it.freeQty) * it.unitFactor;
    const returned = done.reduce((a, p) => a + p.qty, 0);
    return {
      item: it,
      sold,
      returned,
      remaining: sold - returned,
      creditedTaxable: done.reduce((a, p) => a + p.taxable, 0),
      creditedTax: done.reduce((a, p) => a + p.tax, 0),
    };
  });
  return { sale, lines };
}

/**
 * Credit for returning `units` of a sale line. Priced at the line's average per-unit value
 * (free goods included), so returning everything credits exactly what was billed.
 * The last units returned take the remainder, so rounding never drifts.
 */
export function creditFor(
  line: { item: { taxable: number; tax: number; gstRate: number }; sold: number; remaining: number; creditedTaxable: number; creditedTax: number },
  units: number,
) {
  if (units === line.remaining) {
    const taxable = line.item.taxable - line.creditedTaxable;
    const tax = line.item.tax - line.creditedTax;
    return { taxable, tax, amount: taxable + tax };
  }
  const taxable = Math.round((line.item.taxable * units) / line.sold);
  const tax = Math.round((taxable * line.item.gstRate) / 100);
  return { taxable, tax, amount: taxable + tax };
}

export async function createSaleReturn(
  s: Session,
  input: { saleId: string; date: string; note?: string; lines: ReturnLine[] },
) {
  const lines = input.lines.filter((l) => l.units > 0);
  if (!lines.length) throw new BusinessError("Enter how many units are coming back.");
  for (const l of lines) if (!Number.isInteger(l.units)) throw new BusinessError("Return quantities must be whole numbers.");

  return db.$transaction(async (tx) => {
    // Lock the sale so two returns against it can't over-return at the same time.
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${input.saleId} AND "businessId" = ${s.businessId} FOR UPDATE`;
    const { sale, lines: avail } = await returnableLines(tx, s.businessId, input.saleId);
    if (sale.status !== "ACTIVE") throw new BusinessError("This invoice is cancelled, so nothing can be returned against it.");
    const byItem = new Map(avail.map((a) => [a.item.id, a]));

    const priced = lines.map((l) => {
      const a = byItem.get(l.saleItemId);
      if (!a) throw new BusinessError("That item isn't on this invoice.");
      if (l.units > a.remaining)
        throw new BusinessError(
          `${a.item.product.name}: only ${a.remaining} ${a.item.product.unit} can still be returned (sold ${a.sold}, already returned ${a.returned}).`,
        );
      return { ...l, a, ...creditFor(a, l.units) };
    });

    const taxable = priced.reduce((x, p) => x + p.taxable, 0);
    const tax = priced.reduce((x, p) => x + p.tax, 0);
    const cgst = sale.interState ? 0 : Math.floor(tax / 2);
    const sgst = sale.interState ? 0 : tax - cgst;
    const igst = sale.interState ? tax : 0;
    const exact = taxable + tax;
    const total = Math.round(exact / 100) * 100;

    const biz = await tx.business.update({
      where: { id: s.businessId },
      data: { nextReturnNo: { increment: 1 } },
      select: { nextReturnNo: true, creditNotePrefix: true },
    });
    const number = `${biz.creditNotePrefix}${String(biz.nextReturnNo - 1).padStart(5, "0")}`;
    const date = new Date(input.date);

    const cn = await tx.invoice.create({
      data: {
        businessId: s.businessId,
        kind: "SALE_RETURN",
        number,
        date,
        partyId: sale.partyId,
        interState: sale.interState,
        taxable,
        cgst,
        sgst,
        igst,
        roundOff: total - exact,
        total,
        note: input.note,
        returnOfId: sale.id,
        createdById: s.userId,
      },
    });

    for (const p of priced) {
      const it = p.a.item;
      const batches = await putBack(tx, s, sale.id, it.productId, p.units, cn.id, p.condition);
      await tx.invoiceItem.create({
        data: {
          invoiceId: cn.id,
          productId: it.productId,
          returnOfItemId: it.id,
          batchInfo: batches.map((b) => `${b.batchNo} × ${b.qty}`).join(", ") + (p.condition === "GOOD" ? "" : ` (${p.condition.toLowerCase()})`),
          unit: it.product.unit,
          unitFactor: 1,
          qty: p.units,
          freeQty: 0,
          rate: Math.round(p.taxable / p.units),
          discountPct: 0,
          gstRate: it.gstRate,
          taxable: p.taxable,
          tax: p.tax,
          amount: p.amount,
        },
      });
    }

    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: sale.partyId,
        date,
        type: "SALE_RETURN",
        credit: total, // reduces what they owe
        refId: cn.id,
        narration: `Credit note ${number} (goods returned from ${sale.number})`,
        createdById: s.userId,
      },
    });

    return cn;
  });
}

/**
 * Put returned units back into the batches this sale took them from (latest expiry first,
 * so the freshest stock is restored). Damaged/expired units are then written off with an
 * ADJUSTMENT, so they show in "stock lost" and never get sold again.
 */
async function putBack(tx: Tx, s: Session, saleId: string, productId: string, units: number, returnId: string, condition: ReturnCondition) {
  const sold = await tx.stockMovement.findMany({
    where: { invoiceId: saleId, productId, type: "SALE" },
    include: { batch: true },
  });
  const already = await tx.stockMovement.groupBy({
    by: ["batchId"],
    where: { productId, type: "RETURN_IN", invoice: { returnOfId: saleId, status: "ACTIVE" } },
    _sum: { qty: true },
  });
  const back = new Map(already.map((r) => [r.batchId, r._sum.qty ?? 0]));
  const room = new Map<string, { batch: (typeof sold)[number]["batch"]; free: number }>();
  for (const m of sold) {
    const r = room.get(m.batchId) ?? { batch: m.batch, free: -(back.get(m.batchId) ?? 0) };
    r.free += -m.qty;
    room.set(m.batchId, r);
  }
  const order = [...room.values()].sort((a, b) => (b.batch.expiry?.getTime() ?? Infinity) - (a.batch.expiry?.getTime() ?? Infinity));

  const used: { batchNo: string; qty: number }[] = [];
  let left = units;
  for (const r of order) {
    if (!left) break;
    const put = Math.min(left, r.free);
    if (put <= 0) continue;
    await tx.batch.update({ where: { id: r.batch.id }, data: { qtyOnHand: { increment: put } } });
    await tx.stockMovement.create({
      data: { businessId: s.businessId, productId, batchId: r.batch.id, qty: put, type: "RETURN_IN", invoiceId: returnId, createdById: s.userId },
    });
    if (condition !== "GOOD") {
      await tx.batch.update({ where: { id: r.batch.id }, data: { qtyOnHand: { decrement: put } } });
      await tx.stockMovement.create({
        data: {
          businessId: s.businessId,
          productId,
          batchId: r.batch.id,
          qty: -put,
          type: "ADJUSTMENT",
          reason: condition,
          invoiceId: returnId,
          note: "Returned by customer, not resellable",
          createdById: s.userId,
        },
      });
    }
    used.push({ batchNo: r.batch.batchNo, qty: put });
    left -= put;
  }
  if (left) throw new BusinessError("Couldn't match the returned units to the batches sold. Please contact support.");
  return used;
}
