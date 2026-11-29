import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelInvoice, createPurchase, createSale, partyBalance } from "@/lib/services/invoices";
import { cancelPayment, recordPayment } from "@/lib/services/payments";
import { adjustStock } from "@/lib/services/stock";
import { cacheMismatches, makeBusiness, stockOf } from "./helpers";

afterAll(() => db.$disconnect());

describe("purchases", () => {
  it("adds stock and records what we owe the supplier", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const inv = await t.buy(sup.id, { productId: p.id, qty: 100, rate: 800 }); // ₹800 + 5% = ₹840

    expect(await stockOf(p.id)).toBe(100);
    expect(inv.total).toBe(84000);
    expect(await partyBalance(db, t.business.id, sup.id)).toBe(-84000); // negative = we owe them
  });

  it("counts cartons in base units, including free goods", async () => {
    const t = await makeBusiness();
    const p = await t.product({ caseUnit: "CTN", packSize: 48 });
    const sup = await t.party("SUPPLIER");
    await t.buy(sup.id, { productId: p.id, unit: "CTN", qty: 2, freeQty: 1, rate: 40000 });

    expect(await stockOf(p.id)).toBe(144); // (2 + 1) × 48
    const batch = await db.batch.findFirstOrThrow({ where: { productId: p.id } });
    expect(batch.purchasePrice).toBe(Math.round(80000 / 144)); // ₹800 taxable spread over all 144 packets incl. free (excl. GST)
  });

  it("rejects a unit the product doesn't have", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    await expect(t.buy(sup.id, { productId: p.id, unit: "BOX", qty: 1 })).rejects.toThrow(/can't be billed in BOX/);
  });

  it("blocks entering the same supplier bill twice, but allows it again after cancelling", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const bill = () =>
      createPurchase(t.s, {
        partyId: sup.id,
        number: "X-1",
        date: "2026-11-01",
        lines: [{ productId: p.id, batchNo: "B1", qty: 1, freeQty: 0, rate: 100, mrp: 150, discountPct: 0 }],
      });
    const first = await bill();
    await expect(bill()).rejects.toThrow();
    await cancelInvoice(t.s, first.id, "Wrong rate");
    await expect(bill()).resolves.toBeTruthy();
  });
});

describe("sales", () => {
  it("takes stock from the batch that expires first (FEFO), across batches", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10, batchNo: "LATE", expiry: "2027-06-01" });
    await t.buy(sup.id, { productId: p.id, qty: 10, batchNo: "EARLY", expiry: "2027-01-01" });

    await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 14, freeQty: 0, rate: 1000, discountPct: 0 }] });

    const left = Object.fromEntries((await db.batch.findMany({ where: { productId: p.id } })).map((b) => [b.batchNo, b.qtyOnHand]));
    expect(left).toEqual({ EARLY: 0, LATE: 6 });
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });

  it("refuses to sell more than is in stock, and changes nothing", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 5 });

    await expect(
      createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 6, freeQty: 0, rate: 1000, discountPct: 0 }] }),
    ).rejects.toThrow();
    expect(await stockOf(p.id)).toBe(5);
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(0);
    expect(await db.invoice.count({ where: { businessId: t.business.id, kind: "SALE" } })).toBe(0);
  });

  it("sells in cartons and removes packets from stock", async () => {
    const t = await makeBusiness();
    const p = await t.product({ caseUnit: "CTN", packSize: 48 });
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 200 });

    const inv = await createSale(t.s, {
      partyId: cus.id,
      date: "2026-11-02",
      lines: [{ productId: p.id, unit: "CTN", qty: 3, freeQty: 0, rate: 48000, discountPct: 0 }],
    });
    expect(await stockOf(p.id)).toBe(200 - 144);
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: inv.id } });
    expect(item).toMatchObject({ unit: "CTN", unitFactor: 48, qty: 3 });
  });

  it("enforces the customer's credit limit unless overridden", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER", { creditLimit: 100000 }); // ₹1,000
    await t.buy(sup.id, { productId: p.id, qty: 100 });
    const line = { productId: p.id, qty: 100, freeQty: 0, rate: 1000, discountPct: 0 }; // ₹1,050

    await expect(createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] })).rejects.toThrow(/Credit limit/);
    await expect(createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line], allowOverCredit: true })).resolves.toBeTruthy();
  });

  it("numbers sale invoices one after another", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const line = { productId: p.id, qty: 1, freeQty: 0, rate: 1000, discountPct: 0 };
    const a = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] });
    const b = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] });
    expect([a.number, b.number]).toEqual(["INV-00001", "INV-00002"]);
  });
});

describe("cancelling", () => {
  it("cancelling a sale puts the stock back and clears the customer's due", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const inv = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 4, freeQty: 0, rate: 1000, discountPct: 0 }] });
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(4200);

    await cancelInvoice(t.s, inv.id, "Wrong customer");

    expect(await stockOf(p.id)).toBe(10);
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(0);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe("CANCELLED");
    // History is kept: original + reversing rows, nothing deleted.
    expect(await db.stockMovement.count({ where: { invoiceId: inv.id } })).toBe(2);
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });

  it("can't cancel the same bill twice", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const inv = await t.buy(sup.id, { productId: p.id, qty: 10 });
    await cancelInvoice(t.s, inv.id, "Typo");
    await expect(cancelInvoice(t.s, inv.id, "Again")).rejects.toThrow();
    expect(await partyBalance(db, t.business.id, sup.id)).toBe(0);
  });

  it("can't cancel a purchase whose stock has already been sold", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    const pur = await t.buy(sup.id, { productId: p.id, qty: 10 });
    await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 3, freeQty: 0, rate: 1000, discountPct: 0 }] });

    await expect(cancelInvoice(t.s, pur.id, "Wrong")).rejects.toThrow(/Can't cancel/);
    expect(await stockOf(p.id)).toBe(7);
  });

  it("cancelling a carton purchase removes exactly the packets it added", async () => {
    const t = await makeBusiness();
    const p = await t.product({ caseUnit: "CTN", packSize: 48 });
    const sup = await t.party("SUPPLIER");
    const pur = await t.buy(sup.id, { productId: p.id, unit: "CTN", qty: 5 });
    expect(await stockOf(p.id)).toBe(240);
    await cancelInvoice(t.s, pur.id, "Entered twice");
    expect(await stockOf(p.id)).toBe(0);
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });
});

describe("payments", () => {
  it("money received reduces what the customer owes; cancelling restores it", async () => {
    const t = await makeBusiness();
    const cus = await t.party("CUSTOMER");
    await db.ledgerEntry.create({
      data: { businessId: t.business.id, partyId: cus.id, date: new Date(), type: "OPENING", debit: 50000, credit: 0, narration: "Opening balance" },
    });
    const pay = await recordPayment(t.s, { partyId: cus.id, direction: "IN", amount: 20000, mode: "UPI", date: "2026-11-03" });
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(30000);

    await cancelPayment(t.s, pay.id, "Bounced");
    expect(await partyBalance(db, t.business.id, cus.id)).toBe(50000);
    await expect(cancelPayment(t.s, pay.id, "Again")).rejects.toThrow();
  });

  it("money paid to a supplier reduces what we owe", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    await t.buy(sup.id, { productId: p.id, qty: 100, rate: 800 }); // we owe ₹840
    await recordPayment(t.s, { partyId: sup.id, direction: "OUT", amount: 40000, mode: "BANK", date: "2026-11-03" });
    expect(await partyBalance(db, t.business.id, sup.id)).toBe(-44000);
  });

  it("rejects zero or negative amounts", async () => {
    const t = await makeBusiness();
    const cus = await t.party("CUSTOMER");
    await expect(recordPayment(t.s, { partyId: cus.id, direction: "IN", amount: 0, mode: "CASH", date: "2026-11-03" })).rejects.toThrow();
  });
});

describe("stock adjustments", () => {
  it("sets stock to the counted number and records the difference", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    await t.buy(sup.id, { productId: p.id, qty: 50 });
    const batch = await db.batch.findFirstOrThrow({ where: { productId: p.id } });

    const m = await adjustStock(t.s, { batchId: batch.id, countedQty: 46, reason: "DAMAGED" });
    expect(m.qty).toBe(-4);
    expect(await stockOf(p.id)).toBe(46);
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });
});

describe("business isolation", () => {
  it("one business can't sell, cancel or adjust another business's data", async () => {
    const a = await makeBusiness();
    const b = await makeBusiness();
    const pa = await a.product();
    const supA = await a.party("SUPPLIER");
    const purA = await a.buy(supA.id, { productId: pa.id, qty: 10 });
    const batchA = await db.batch.findFirstOrThrow({ where: { productId: pa.id } });
    const cusB = await b.party("CUSTOMER");

    await expect(
      createSale(b.s, { partyId: cusB.id, date: "2026-11-02", lines: [{ productId: pa.id, qty: 1, freeQty: 0, rate: 1, discountPct: 0 }] }),
    ).rejects.toThrow(/Unknown product/);
    await expect(cancelInvoice(b.s, purA.id, "x")).rejects.toThrow();
    await expect(adjustStock(b.s, { batchId: batchA.id, countedQty: 0, reason: "THEFT" })).rejects.toThrow();
    await expect(recordPayment(b.s, { partyId: supA.id, direction: "OUT", amount: 100, mode: "CASH", date: "2026-11-03" })).rejects.toThrow();

    expect(await stockOf(pa.id)).toBe(10);
    expect(await partyBalance(db, a.business.id, supA.id)).toBe(-8400);
  });
});
