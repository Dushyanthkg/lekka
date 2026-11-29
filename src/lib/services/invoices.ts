import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { calcInvoice, calcLine } from "@/lib/gst";
import type { Session } from "@/lib/session";

type Tx = Prisma.TransactionClient;

export class BusinessError extends Error {}

// ─── Purchases (stock IN, we owe supplier) ──────────────────────

/** Base units per billed unit. Only the product's own unit or its case unit are allowed. */
function unitFactor(p: { name: string; unit: string; caseUnit: string | null; packSize: number }, unit?: string) {
  if (!unit || unit === p.unit) return { unit: p.unit, factor: 1 };
  if (p.caseUnit && unit === p.caseUnit) return { unit: p.caseUnit, factor: p.packSize };
  throw new BusinessError(`${p.name} can't be billed in ${unit}.`);
}

export type PurchaseLine = {
  productId: string;
  unit?: string;
  batchNo: string;
  expiry?: string | null; // yyyy-mm-dd
  mrp: number; // paise
  qty: number;
  freeQty: number;
  rate: number; // paise excl GST
  discountPct: number;
};

export async function createPurchase(
  s: Session,
  input: { partyId: string; number: string; date: string; note?: string; lines: PurchaseLine[] },
) {
  if (!input.lines.length) throw new BusinessError("Add at least one item.");

  return db.$transaction(async (tx) => {
    const { business, party, products } = await loadContext(tx, s, input.partyId, input.lines);
    if (party.type === "CUSTOMER") throw new BusinessError(`${party.name} is not a supplier.`);
    const interState = !!party.stateCode && party.stateCode !== business.stateCode;

    const priced = input.lines.map((l) => {
      const p = products.get(l.productId)!;
      if (l.qty <= 0 && l.freeQty <= 0) throw new BusinessError(`Quantity missing for ${p.name}.`);
      if (!l.batchNo.trim()) throw new BusinessError(`Batch number missing for ${p.name}.`);
      return { ...l, ...unitFactor(p, l.unit), gstRate: p.gstRate, ...calcLine({ ...l, gstRate: p.gstRate }) };
    });
    const totals = calcInvoice(priced, interState);
    const date = new Date(input.date);

    const dup = await tx.invoice.findFirst({
      where: {
        businessId: s.businessId,
        kind: "PURCHASE",
        partyId: party.id,
        number: input.number.trim(),
        status: "ACTIVE",
      },
    });
    if (dup)
      throw new BusinessError(
        `Bill ${dup.number} from ${party.name} is already entered. Cancel it first to re-enter it.`,
      );

    const invoice = await tx.invoice.create({
      data: {
        businessId: s.businessId,
        kind: "PURCHASE",
        number: input.number.trim(),
        date,
        partyId: party.id,
        interState,
        note: input.note,
        createdById: s.userId,
        ...totals,
        items: {
          create: priced.map((l) => ({
            productId: l.productId,
            batchInfo: l.batchNo,
            unit: l.unit,
            unitFactor: l.factor,
            qty: l.qty,
            freeQty: l.freeQty,
            rate: l.rate,
            discountPct: l.discountPct,
            gstRate: l.gstRate,
            taxable: l.taxable,
            tax: l.tax,
            amount: l.amount,
          })),
        },
      },
    });

    for (const l of priced) {
      const units = (l.qty + l.freeQty) * l.factor; // in base units
      // Effective cost per base unit including free goods — used for margin reports.
      const unitCost = units ? Math.round(l.taxable / units) : l.rate;
      const batch = await tx.batch.upsert({
        where: { productId_batchNo: { productId: l.productId, batchNo: l.batchNo.trim() } },
        create: {
          businessId: s.businessId,
          productId: l.productId,
          batchNo: l.batchNo.trim(),
          expiry: l.expiry ? new Date(l.expiry) : null,
          mrp: l.mrp,
          purchasePrice: unitCost,
          qtyOnHand: units,
        },
        update: { qtyOnHand: { increment: units }, mrp: l.mrp, purchasePrice: unitCost },
      });
      await tx.stockMovement.create({
        data: {
          businessId: s.businessId,
          productId: l.productId,
          batchId: batch.id,
          qty: units,
          type: "PURCHASE",
          invoiceId: invoice.id,
          createdById: s.userId,
        },
      });
    }

    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: party.id,
        date,
        type: "PURCHASE",
        credit: totals.total, // we owe them
        refId: invoice.id,
        narration: `Purchase bill ${invoice.number}`,
        createdById: s.userId,
      },
    });

    return invoice;
  });
}

// ─── Sales (stock OUT via FEFO, customer owes us) ───────────────

export type SaleLine = {
  productId: string;
  unit?: string;
  qty: number;
  freeQty: number;
  rate: number;
  discountPct: number;
};

export async function createSale(
  s: Session,
  input: { partyId: string; date: string; note?: string; lines: SaleLine[]; allowOverCredit?: boolean },
) {
  if (!input.lines.length) throw new BusinessError("Add at least one item.");

  return db.$transaction(async (tx) => {
    const { business, party, products } = await loadContext(tx, s, input.partyId, input.lines);
    if (party.type === "SUPPLIER") throw new BusinessError(`${party.name} is not a customer.`);
    const interState = !!party.stateCode && party.stateCode !== business.stateCode;

    const priced = input.lines.map((l) => {
      const p = products.get(l.productId)!;
      if (l.qty <= 0 && l.freeQty <= 0) throw new BusinessError(`Quantity missing for ${p.name}.`);
      return { ...l, ...unitFactor(p, l.unit), gstRate: p.gstRate, ...calcLine({ ...l, gstRate: p.gstRate }) };
    });
    const totals = calcInvoice(priced, interState);

    // Credit limit check
    if (party.creditLimit > 0 && !input.allowOverCredit) {
      const bal = await partyBalance(tx, s.businessId, party.id);
      if (bal + totals.total > party.creditLimit)
        throw new BusinessError(
          `Credit limit exceeded for ${party.name}: limit ₹${party.creditLimit / 100}, ` +
            `current due ₹${bal / 100}, this bill ₹${totals.total / 100}.`,
        );
    }

    // Allocate a gap-free invoice number atomically.
    const biz = await tx.business.update({
      where: { id: s.businessId },
      data: { nextSaleNo: { increment: 1 } },
      select: { nextSaleNo: true },
    });
    const number = `${business.invoicePrefix}${String(biz.nextSaleNo - 1).padStart(5, "0")}`;
    const date = new Date(input.date);

    const invoice = await tx.invoice.create({
      data: {
        businessId: s.businessId,
        kind: "SALE",
        number,
        date,
        partyId: party.id,
        interState,
        note: input.note,
        createdById: s.userId,
        ...totals,
      },
    });

    for (const l of priced) {
      const p = products.get(l.productId)!;
      const used = await allocateFEFO(tx, s, p.id, p.name, (l.qty + l.freeQty) * l.factor, invoice.id);
      await tx.invoiceItem.create({
        data: {
          invoiceId: invoice.id,
          productId: l.productId,
          batchInfo: used.map((u) => `${u.batchNo} × ${u.qty}`).join(", "),
          unit: l.unit,
          unitFactor: l.factor,
          qty: l.qty,
          freeQty: l.freeQty,
          rate: l.rate,
          discountPct: l.discountPct,
          gstRate: l.gstRate,
          taxable: l.taxable,
          tax: l.tax,
          amount: l.amount,
        },
      });
    }

    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: party.id,
        date,
        type: "SALE",
        debit: totals.total, // they owe us
        refId: invoice.id,
        narration: `Sales invoice ${number}`,
        createdById: s.userId,
      },
    });

    return invoice;
  });
}

/**
 * First-Expiry-First-Out: take stock from the batch that expires soonest,
 * so snacks/chocolates don't expire in the godown.
 */
async function allocateFEFO(
  tx: Tx,
  s: Session,
  productId: string,
  productName: string,
  needed: number,
  invoiceId: string,
) {
  const businessId = s.businessId;
  // Lock this product's batch rows so two simultaneous bills can't sell the same stock.
  await tx.$queryRaw`SELECT id FROM "Batch" WHERE "productId" = ${productId} AND "qtyOnHand" > 0 FOR UPDATE`;
  const batches = await tx.batch.findMany({
    where: { businessId, productId, qtyOnHand: { gt: 0 } },
    orderBy: [{ expiry: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  const available = batches.reduce((a, b) => a + b.qtyOnHand, 0);
  if (available < needed)
    throw new BusinessError(`Not enough stock for ${productName}: need ${needed}, have ${available}.`);

  const used: { batchNo: string; qty: number }[] = [];
  let left = needed;
  for (const b of batches) {
    if (!left) break;
    const take = Math.min(left, b.qtyOnHand);
    await tx.batch.update({ where: { id: b.id }, data: { qtyOnHand: { decrement: take } } });
    await tx.stockMovement.create({
      data: { businessId, productId, batchId: b.id, qty: -take, type: "SALE", invoiceId, createdById: s.userId },
    });
    used.push({ batchNo: b.batchNo, qty: take });
    left -= take;
  }
  return used;
}

// ─── Cancelling a bill (never deletes — adds reversing rows) ────

export async function cancelInvoice(s: Session, invoiceId: string, reason: string) {
  if (!reason.trim()) throw new BusinessError("Please give a reason for cancelling.");

  return db.$transaction(async (tx) => {
    // Lock the invoice row so it can't be cancelled twice at the same time.
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} AND "businessId" = ${s.businessId} FOR UPDATE`;
    const inv = await tx.invoice.findFirst({
      where: { id: invoiceId, businessId: s.businessId },
      include: { moves: true },
    });
    if (!inv) throw new BusinessError("Bill not found.");
    if (inv.status === "CANCELLED") throw new BusinessError("This bill is already cancelled.");

    const label =
      inv.kind === "SALE" ? `Sales invoice ${inv.number}` : inv.kind === "SALE_RETURN" ? `Credit note ${inv.number}` : `Purchase bill ${inv.number}`;
    // Every movement this bill made (a credit note can have RETURN_IN + write-off ADJUSTMENT rows).
    const original = inv.moves.filter((m) => m.type !== "CANCELLATION");

    if (inv.kind === "SALE") {
      const openReturns = await tx.invoice.count({ where: { returnOfId: inv.id, status: "ACTIVE" } });
      if (openReturns)
        throw new BusinessError("This invoice has goods returned against it. Cancel those credit notes first.");
    }

    // Where this bill ADDED stock, that stock must still be in the godown to take it back out.
    const net = new Map<string, number>();
    for (const m of original) net.set(m.batchId, (net.get(m.batchId) ?? 0) + m.qty);
    const adding = [...net].filter(([, q]) => q > 0);
    if (adding.length) {
      const batchIds = adding.map(([id]) => id);
      await tx.$queryRaw`SELECT id FROM "Batch" WHERE id = ANY(${batchIds}) FOR UPDATE`;
      const batches = await tx.batch.findMany({
        where: { id: { in: batchIds } },
        include: { product: { select: { name: true } } },
      });
      const byId = new Map(batches.map((b) => [b.id, b]));
      for (const [batchId, q] of adding) {
        const b = byId.get(batchId)!;
        if (b.qtyOnHand < q)
          throw new BusinessError(
            `Can't cancel: ${q - b.qtyOnHand} of ${b.product.name} (batch ${b.batchNo}) from this bill ` +
              `has already been sold. Cancel those sales first, or use a stock adjustment instead.`,
          );
      }
    }

    for (const m of original) {
      await tx.batch.update({ where: { id: m.batchId }, data: { qtyOnHand: { increment: -m.qty } } });
      await tx.stockMovement.create({
        data: {
          businessId: s.businessId,
          productId: m.productId,
          batchId: m.batchId,
          qty: -m.qty,
          type: "CANCELLATION",
          invoiceId: inv.id,
          note: `Cancelled ${label}`,
          createdById: s.userId,
        },
      });
    }

    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: inv.partyId,
        date: new Date(),
        type: "CANCELLATION",
        // Opposite side of the original entry (sales debit the customer; purchases and credit notes credit).
        debit: inv.kind === "SALE" ? 0 : inv.total,
        credit: inv.kind === "SALE" ? inv.total : 0,
        refId: inv.id,
        narration: `Cancelled ${label} — ${reason.trim()}`,
        createdById: s.userId,
      },
    });

    return tx.invoice.update({
      where: { id: inv.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: s.userId,
        cancelReason: reason.trim(),
      },
    });
  });
}

async function loadContext(
  tx: Tx,
  s: Session,
  partyId: string,
  lines: { productId: string }[],
) {
  const [business, party, productRows] = await Promise.all([
    tx.business.findUniqueOrThrow({ where: { id: s.businessId } }),
    tx.party.findFirst({ where: { id: partyId, businessId: s.businessId } }),
    tx.product.findMany({
      where: { businessId: s.businessId, id: { in: lines.map((l) => l.productId) } },
    }),
  ]);
  if (!party) throw new BusinessError("Choose a party.");
  const products = new Map(productRows.map((p) => [p.id, p]));
  for (const l of lines) {
    const p = products.get(l.productId);
    if (!p) throw new BusinessError("Unknown product.");
    if (!p.active) throw new BusinessError(`${p.name} is marked "stopped selling". Turn it back on in Products first.`);
  }
  return { business, party, products };
}

export async function partyBalance(tx: Tx | typeof db, businessId: string, partyId: string) {
  const agg = await tx.ledgerEntry.aggregate({
    where: { businessId, partyId },
    _sum: { debit: true, credit: true },
  });
  return (agg._sum.debit ?? 0) - (agg._sum.credit ?? 0);
}
