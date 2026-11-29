import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { findSimilar } from "@/lib/names";
import { canonicalLabel, renameLabel } from "@/lib/products";
import { createSale } from "@/lib/services/invoices";
import { makeBusiness } from "./helpers";

afterAll(() => db.$disconnect());

describe("near-duplicate names", () => {
  const brands = ["Britannia", "Parle", "Sunfeast", "Cadbury"];
  it.each([
    ["britannia", "Britannia"], // case
    ["Brit", "Britannia"], // short form
    ["Britania", "Britannia"], // typo
    ["Cadburys", "Cadbury"],
    ["PARLE", "Parle"],
  ])("%s → %s", (typed, expected) => expect(findSimilar(typed, brands)).toBe(expected));

  it("doesn't suggest for exact, unrelated or very short names", () => {
    expect(findSimilar("Britannia", brands)).toBeNull();
    expect(findSimilar("Parle ", brands)).toBeNull(); // same after trimming
    expect(findSimilar("Nestle", brands)).toBeNull();
    expect(findSimilar("Br", brands)).toBeNull();
  });
});

describe("brand/category spelling on save", () => {
  it("reuses the existing spelling when only case or spaces differ", async () => {
    const t = await makeBusiness();
    await db.product.create({ data: { businessId: t.business.id, name: "A", brand: "Britannia", salePrice: 1 } });
    expect(await canonicalLabel(t.business.id, "brand", "BRITANNIA ")).toBe("Britannia");
    expect(await canonicalLabel(t.business.id, "brand", "Parle")).toBe("Parle");
  });

  it("only looks at the same business", async () => {
    const a = await makeBusiness();
    const b = await makeBusiness();
    await db.product.create({ data: { businessId: a.business.id, name: "A", brand: "Britannia", salePrice: 1 } });
    expect(await canonicalLabel(b.business.id, "brand", "BRITANNIA")).toBe("BRITANNIA");
  });

  it("merging moves every product to the other name, in that business only", async () => {
    const a = await makeBusiness();
    const b = await makeBusiness();
    for (const brand of ["Brit", "Brit", "Britannia"]) await db.product.create({ data: { businessId: a.business.id, name: brand + Math.random(), brand, salePrice: 1 } });
    await db.product.create({ data: { businessId: b.business.id, name: "x", brand: "Brit", salePrice: 1 } });

    expect(await renameLabel(a.business.id, "brand", "Brit", "Britannia")).toBe(2);
    expect(await db.product.count({ where: { businessId: a.business.id, brand: "Britannia" } })).toBe(3);
    expect(await db.product.count({ where: { businessId: b.business.id, brand: "Brit" } })).toBe(1);
  });
});

describe("stopped products", () => {
  it("can't be put on a new bill, but old stock and bills stay", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    await db.product.update({ where: { id: p.id }, data: { active: false } });

    const line = { productId: p.id, qty: 1, freeQty: 0, rate: 1000, discountPct: 0 };
    await expect(createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] })).rejects.toThrow(/stopped selling/);
    await expect(t.buy(sup.id, { productId: p.id, qty: 1 })).rejects.toThrow(/stopped selling/);

    await db.product.update({ where: { id: p.id }, data: { active: true } });
    await expect(createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] })).resolves.toBeTruthy();
  });
});

describe("data fix for old bill lines", () => {
  it("relabels lines saved as PCS with the product's own unit; carton lines untouched", async () => {
    const t = await makeBusiness();
    const p = await t.product({ unit: "PAC", caseUnit: "CTN", packSize: 48 });
    const sup = await t.party("SUPPLIER");
    const inv = await t.buy(sup.id, { productId: p.id, qty: 2, unit: "CTN" });
    const old = await db.invoiceItem.create({
      data: { invoiceId: inv.id, productId: p.id, unit: "PCS", unitFactor: 1, qty: 5, rate: 1, gstRate: 5, taxable: 5, tax: 0, amount: 5 },
    });

    await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261130011719_fix_old_line_units/migration.sql", "utf8"));

    expect((await db.invoiceItem.findUniqueOrThrow({ where: { id: old.id } })).unit).toBe("PAC");
    const carton = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: inv.id, unitFactor: 48 } });
    expect(carton.unit).toBe("CTN");
  });
});
