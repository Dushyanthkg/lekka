import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelInvoice, createSale, partyBalance } from "@/lib/services/invoices";
import { createSaleReturn } from "@/lib/services/returns";
import { cacheMismatches, makeBusiness, stockOf } from "./helpers";

afterAll(() => db.$disconnect());

async function setup(o: { caseUnit?: string; packSize?: number } = {}) {
  const t = await makeBusiness();
  const p = await t.product(o.caseUnit ? { caseUnit: o.caseUnit, packSize: o.packSize } : {});
  const sup = await t.party("SUPPLIER");
  const cus = await t.party("CUSTOMER");
  return { t, p, sup, cus };
}

describe("sales returns (credit notes)", () => {
  it("good goods go back to stock and the customer's due goes down", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(10500);

    const cn = await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 4, condition: "GOOD" }] });

    expect(cn.number).toBe("CN-00001");
    expect(cn.total).toBe(4200); // 4 × ₹10 + 5%
    expect(await stockOf(p.id)).toBe(44);
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(6300);
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });

  it("damaged returns reduce the due but don't come back into sellable stock", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });

    await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 3, condition: "DAMAGED" }] });
    expect(await stockOf(p.id)).toBe(40);
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(10500 - 3200); // 3150 rounds to ₹32
    const writeOff = await db.stockMovement.findFirstOrThrow({ where: { productId: p.id, type: "ADJUSTMENT" } });
    expect(writeOff).toMatchObject({ qty: -3, reason: "DAMAGED" });
  });

  it("can't return more than was sold, across several credit notes", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });

    await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 7, condition: "GOOD" }] });
    await expect(
      createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-06", lines: [{ saleItemId: item.id, units: 4, condition: "GOOD" }] }),
    ).rejects.toThrow(/only 3/);
  });

  it("returning everything in parts credits exactly the invoice line, to the paisa", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    // 7 × ₹33.33, 2 free → awkward per-unit value
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 7, freeQty: 2, rate: 3333, discountPct: 3 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });
    for (const units of [2, 4, 3])
      await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units, condition: "GOOD" }] });

    const cnItems = await db.invoiceItem.findMany({ where: { returnOfItemId: item.id } });
    expect(cnItems.reduce((a, i) => a + i.taxable, 0)).toBe(item.taxable);
    expect(cnItems.reduce((a, i) => a + i.tax, 0)).toBe(item.tax);
    expect(await stockOf(p.id)).toBe(50);
  });

  it("carton sales can be returned in loose packets, into the batches they came from", async () => {
    const { t, p, sup, cus } = await setup({ caseUnit: "CTN", packSize: 48 });
    await t.buy(sup.id, { productId: p.id, qty: 30, batchNo: "EARLY", expiry: "2027-01-01" });
    await t.buy(sup.id, { productId: p.id, qty: 100, batchNo: "LATE", expiry: "2027-06-01" });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, unit: "CTN", qty: 1, freeQty: 0, rate: 48000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });
    // sold 30 from EARLY + 18 from LATE; return 20 → LATE gets its 18 back first, then 2 to EARLY
    await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 20, condition: "GOOD" }] });

    const left = Object.fromEntries((await db.batch.findMany({ where: { productId: p.id } })).map((b) => [b.batchNo, b.qtyOnHand]));
    expect(left).toEqual({ EARLY: 2, LATE: 100 });
  });

  it("cancelling a credit note puts the due back; the sale can't be cancelled while it has returns", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });
    const cn = await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 5, condition: "DAMAGED" }] });

    await expect(cancelInvoice(t.s, sale.id, "oops")).rejects.toThrow(/credit notes first/);
    await cancelInvoice(t.s, cn.id, "Entered by mistake");
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(10500);
    expect(await stockOf(p.id)).toBe(40);
    expect(await cacheMismatches(t.business.id)).toBe(0);

    // the 5 units are returnable again, and now the sale itself can be cancelled
    await cancelInvoice(t.s, sale.id, "Wrong customer");
    expect(await stockOf(p.id)).toBe(50);
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(0);
  });

  it("can't cancel a credit note if the returned goods were already resold", async () => {
    const { t, p, sup, cus } = await setup();
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });
    const cn = await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 4, condition: "GOOD" }] });
    await createSale(t.s, { partyId: cus.id, date: "2026-11-06", lines: [{ productId: p.id, qty: 4, freeQty: 0, rate: 1000, discountPct: 0 }] });

    await expect(cancelInvoice(t.s, cn.id, "x")).rejects.toThrow(/already been sold/);
  });

  it("uses the business's credit note prefix and another business can't return against this sale", async () => {
    const { t, p, sup, cus } = await setup();
    await db.business.update({ where: { id: t.business.id }, data: { creditNotePrefix: "SLD/CN/" } });
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const sale = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 2, freeQty: 0, rate: 1000, discountPct: 0 }] });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: sale.id } });

    const other = await makeBusiness();
    await expect(
      createSaleReturn(other.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 1, condition: "GOOD" }] }),
    ).rejects.toThrow(/not found/);
    const cn = await createSaleReturn(t.s, { saleId: sale.id, date: "2026-11-05", lines: [{ saleItemId: item.id, units: 1, condition: "GOOD" }] });
    expect(cn.number).toBe("SLD/CN/00001");
  });
});
