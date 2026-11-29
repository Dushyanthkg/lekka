import { afterAll, describe, expect, it } from "vitest";
import { isRateLimited, pruneAuthData, recordAttempt } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { createVerifyToken, verifyEmailWithToken } from "@/lib/email-verify";
import { renameLabelRecord, setProductActiveRecord, updateProductRecord, type ProductInput } from "@/lib/products";
import { createSale } from "@/lib/services/invoices";
import { checkSession } from "@/lib/session";
import { cacheMismatches, makeBusiness, stockOf } from "./helpers";

afterAll(() => db.$disconnect());
const rand = () => Math.random().toString(36).slice(2);

const input = (o: Partial<ProductInput> = {}): ProductInput => ({
  name: `P ${rand()}`,
  unit: "PAC",
  packSize: 1,
  gstRate: 5,
  salePrice: 1000,
  reorderLevel: 0,
  ...o,
});

describe("editing products", () => {
  it("locks the base unit once the product has stock, but allows other changes", async () => {
    const t = await makeBusiness();
    const p = await t.product({ unit: "PAC" });
    const sup = await t.party("SUPPLIER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });

    await expect(updateProductRecord(t.s, p.id, input({ name: p.name, unit: "BOX" }))).rejects.toThrow(/already counted in PAC/);
    const ok = await updateProductRecord(t.s, p.id, input({ name: p.name, unit: "PAC", gstRate: 18, caseUnit: "CTN", packSize: 24 }));
    expect(ok).toMatchObject({ gstRate: 18, caseUnit: "CTN", packSize: 24 });
  });

  it("allows changing the base unit while there's no stock yet", async () => {
    const t = await makeBusiness();
    const p = await t.product({ unit: "PAC" });
    expect((await updateProductRecord(t.s, p.id, input({ name: p.name, unit: "BTL" }))).unit).toBe("BTL");
  });

  it("old bills keep their rate and GST after the product is edited", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const inv = await createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [{ productId: p.id, qty: 1, freeQty: 0, rate: 1000, discountPct: 0 }] });

    await updateProductRecord(t.s, p.id, input({ name: p.name, gstRate: 18, salePrice: 5000 }));
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId: inv.id } });
    expect(item).toMatchObject({ gstRate: 5, rate: 1000 });
  });

  it("staff can't edit, stop or rename; can't touch another business's product", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const staff = { ...t.s, role: "STAFF" as const };
    await expect(updateProductRecord(staff, p.id, input({ name: p.name }))).rejects.toThrow(/owner or an admin/);
    await expect(setProductActiveRecord(staff, p.id, false)).rejects.toThrow(/owner or an admin/);
    await expect(renameLabelRecord(staff, "brand", "A", "B")).rejects.toThrow(/owner or an admin/);

    const other = await makeBusiness();
    await expect(updateProductRecord(other.s, p.id, input())).rejects.toThrow(/not found/);
    await expect(setProductActiveRecord(other.s, p.id, false)).rejects.toThrow(/not found/);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).active).toBe(true);
  });
});

describe("two sales at the same moment", () => {
  it("never sells more than is in stock", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 10 });
    const line = { productId: p.id, qty: 7, freeQty: 0, rate: 1000, discountPct: 0 };

    const results = await Promise.allSettled([
      createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] }),
      createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stockOf(p.id)).toBe(3);
    expect(await cacheMismatches(t.business.id)).toBe(0);
  });

  it("gives every invoice its own number", async () => {
    const t = await makeBusiness();
    const p = await t.product();
    const sup = await t.party("SUPPLIER");
    const cus = await t.party("CUSTOMER");
    await t.buy(sup.id, { productId: p.id, qty: 100 });
    const line = { productId: p.id, qty: 1, freeQty: 0, rate: 1000, discountPct: 0 };

    const invs = await Promise.all(Array.from({ length: 6 }, () => createSale(t.s, { partyId: cus.id, date: "2026-11-02", lines: [line] })));
    expect(new Set(invs.map((i) => i.number)).size).toBe(6);
    expect(await stockOf(p.id)).toBe(94);
  });
});

describe("signup limits and email confirmation", () => {
  it("blocks a 6th signup from the same IP within an hour", async () => {
    const ip = `ip-${rand()}`;
    for (let i = 0; i < 5; i++) await recordAttempt("SIGNUP", `${rand()}@test.local`, ip, true);
    expect(await isRateLimited("SIGNUP", `${rand()}@test.local`, ip)).toBe(true);
    expect(await isRateLimited("SIGNUP", `${rand()}@test.local`, `ip-${rand()}`)).toBe(false);
  });

  it("new accounts get a deadline; confirming removes it; the link works once", async () => {
    const t = await makeBusiness(); // helper users start unconfirmed
    const before = await checkSession(t.s);
    expect(before?.verifyBy).toBeInstanceOf(Date);
    expect(before!.verifyBy!.getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);

    const token = await createVerifyToken(t.user.id);
    expect(await verifyEmailWithToken(token)).toBe(t.user.id);
    expect((await checkSession(t.s))?.verifyBy).toBeNull();
    expect(await verifyEmailWithToken(token)).toBeNull();
  });

  it("an expired confirmation link is refused", async () => {
    const t = await makeBusiness();
    const token = await createVerifyToken(t.user.id, new Date(Date.now() - 49 * 3_600_000));
    expect(await verifyEmailWithToken(token)).toBeNull();
  });
});

describe("housekeeping", () => {
  it("deletes login attempts older than a day, keeps recent ones", async () => {
    const email = `${rand()}@test.local`;
    await db.authAttempt.create({ data: { kind: "LOGIN", email, ip: "x", success: false, createdAt: new Date(Date.now() - 2 * 86_400_000) } });
    await db.authAttempt.create({ data: { kind: "LOGIN", email, ip: "x", success: false } });
    await pruneAuthData();
    expect(await db.authAttempt.count({ where: { email } })).toBe(1);
  });
});
