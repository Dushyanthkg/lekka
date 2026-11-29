import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { gstMonth, toCsv } from "@/lib/gst-report";
import { cancelInvoice, createSale } from "@/lib/services/invoices";
import { createSaleReturn } from "@/lib/services/returns";
import { makeBusiness } from "./helpers";

afterAll(() => db.$disconnect());

async function scenario() {
  const t = await makeBusiness("29"); // Karnataka
  const biscuit = await t.product({ name: "Biscuit", gstRate: 5 });
  const lotion = await t.product({ name: "Lotion", gstRate: 18 });
  await db.product.updateMany({ where: { id: biscuit.id }, data: { hsn: "1905" } });
  await db.product.updateMany({ where: { id: lotion.id }, data: { hsn: "3304" } });
  const supplier = await db.party.create({ data: { businessId: t.business.id, name: "Company", type: "SUPPLIER", gstin: "29AAAAA0000A1Z5", stateCode: "29" } });
  await t.buy(supplier.id, { productId: biscuit.id, qty: 100, rate: 800 });
  await t.buy(supplier.id, { productId: lotion.id, qty: 100, rate: 5000 });

  const registered = await db.party.create({ data: { businessId: t.business.id, name: "Mart", type: "CUSTOMER", gstin: "29BBBBB1111B1Z5", stateCode: "29" } });
  const goa = await db.party.create({ data: { businessId: t.business.id, name: "Goa Shop", type: "CUSTOMER", gstin: "30CCCCC2222C1Z5", stateCode: "30" } });
  const walkIn = await db.party.create({ data: { businessId: t.business.id, name: "Kirana", type: "CUSTOMER" } });

  const s1 = await createSale(t.s, { partyId: registered.id, date: "2026-11-05", lines: [
    { productId: biscuit.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 },
    { productId: lotion.id, qty: 2, freeQty: 0, rate: 10000, discountPct: 0 },
  ] });
  await createSale(t.s, { partyId: goa.id, date: "2026-11-06", lines: [{ productId: biscuit.id, qty: 10, freeQty: 0, rate: 1000, discountPct: 0 }] });
  await createSale(t.s, { partyId: walkIn.id, date: "2026-11-07", lines: [{ productId: biscuit.id, qty: 20, freeQty: 0, rate: 1000, discountPct: 0 }] });
  const cancelled = await createSale(t.s, { partyId: walkIn.id, date: "2026-11-08", lines: [{ productId: biscuit.id, qty: 1, freeQty: 0, rate: 1000, discountPct: 0 }] });
  await cancelInvoice(t.s, cancelled.id, "test");
  await createSale(t.s, { partyId: walkIn.id, date: "2026-12-01", lines: [{ productId: biscuit.id, qty: 5, freeQty: 0, rate: 1000, discountPct: 0 }] }); // next month

  const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: s1.id, productId: biscuit.id } });
  await createSaleReturn(t.s, { saleId: s1.id, date: "2026-11-20", lines: [{ saleItemId: item.id, units: 4, condition: "GOOD" }] });
  return t;
}

describe("monthly GST report", () => {
  it("splits B2B by rate, groups B2C, nets credit notes and counts documents", async () => {
    const t = await scenario();
    const r = await gstMonth(t.business.id, "2026-11");

    // B2B: Mart has two rates on one invoice, Goa shop is inter-state (IGST)
    expect(r.b2b.map((x) => [x.name, x.rate, x.taxable, x.igst, x.cgst + x.sgst])).toEqual([
      ["Mart", 5, 10000, 0, 500],
      ["Mart", 18, 20000, 0, 3600],
      ["Goa Shop", 5, 10000, 500, 0],
    ]);
    // B2C: only the active Kirana sale in November
    expect(r.b2c).toEqual([expect.objectContaining({ pos: "29", rate: 5, taxable: 20000, cgst: 500, sgst: 500 })]);
    // Credit note against Mart
    expect(r.creditNotes).toEqual([expect.objectContaining({ name: "Mart", taxable: 4000, against: expect.stringMatching(/^INV-/) })]);
    // HSN B2B 1905: sold 10 + 10, returned 4 → qty 16, taxable 160 → 16000 paise
    const b2b1905 = r.hsn.find((h) => h.type === "B2B" && h.hsn === "1905")!;
    expect(b2b1905).toMatchObject({ qty: 16, taxable: 16000 });
    // Documents: 4 invoices in November (1 cancelled), 1 credit note
    expect(r.docSummary[0]).toMatchObject({ total: 4, cancelled: 1 });
    expect(r.docSummary[1]).toMatchObject({ total: 1, cancelled: 0 });
    // 3B: outward taxable = 100+200+100+200 − 40 = ₹560; ITC from the two purchase bills
    expect(r.summary.outward.taxable).toBe(56000);
    expect(r.summary.itc.taxable).toBe(80000 + 500000);
  });

  it("produces CSV that Excel can open, with quoted commas", async () => {
    const t = await scenario();
    await db.party.updateMany({ where: { businessId: t.business.id, name: "Mart" }, data: { name: "Mart, Jayanagar" } });
    const r = await gstMonth(t.business.id, "2026-11");
    const b2b = toCsv(r, "b2b");
    expect(b2b.split("\r\n")[0]).toContain("GSTIN/UIN of Recipient");
    expect(b2b).toContain('"Mart, Jayanagar"');
    expect(b2b).toContain("29-Karnataka");
    expect(toCsv(r, "docs").split("\r\n")).toHaveLength(3);
  });

  it("only includes this business's documents", async () => {
    const t = await scenario();
    const other = await makeBusiness();
    const r = await gstMonth(other.business.id, "2026-11");
    expect(r.b2b.length + r.b2c.length + r.purchases.length).toBe(0);
    expect(t.business.id).not.toBe(other.business.id);
  });
});
