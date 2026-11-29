// Demo data: `pnpm db:seed`. Creates a sample distributor with realistic FMCG stock.
// Demo login → email: demo@lekka.test   password: demo12345
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { createPurchase, createSale } from "../src/lib/services/invoices";
import { recordPayment } from "../src/lib/services/payments";
import type { Session } from "../src/lib/session";

const EMAIL = "demo@lekka.test";

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function main() {
  const old = await db.user.findUnique({ where: { email: EMAIL }, include: { memberships: true } });
  if (old) {
    for (const m of old.memberships) {
      const id = m.businessId;
      // Ledger-style tables first (they reference parties/products without cascade).
      await db.ledgerEntry.deleteMany({ where: { businessId: id } });
      await db.payment.deleteMany({ where: { businessId: id } });
      await db.stockMovement.deleteMany({ where: { businessId: id } });
      await db.invoice.deleteMany({ where: { businessId: id } });
      await db.business.delete({ where: { id } });
    }
    await db.user.delete({ where: { id: old.id } });
  }

  const business = await db.business.create({
    data: {
      name: "Sri Lakshmi Distributors",
      stateCode: "36",
      gstin: "36ABCDE1234F1Z5",
      address: "12-4, Market Road, Secunderabad",
      phone: "9000000000",
    },
  });
  const user = await db.user.create({
    data: { name: "Demo Owner", email: EMAIL, passwordHash: await bcrypt.hash("demo12345", 10), emailVerifiedAt: new Date() },
  });
  await db.membership.create({ data: { userId: user.id, businessId: business.id, role: "OWNER" } });
  const s: Session = { userId: user.id, businessId: business.id, role: "OWNER", name: user.name };

  // GST 2.0 rates (from 22 Sep 2025) — snacks, biscuits, chocolates, soaps 5%; lotions 18%.
  const P = (code: string, name: string, brand: string, category: string, hsn: string, gstRate: number, rupees: number, unit: string, caseUnit: string | null, packSize: number, reorderLevel: number) =>
    db.product.create({
      data: { businessId: business.id, code, name, brand, category, hsn, gstRate, salePrice: Math.round(rupees * 100), unit, caseUnit, packSize: caseUnit ? packSize : 1, reorderLevel },
    });

  const products = {
    lays: await P("LAY-CL-52", "Lays Classic Salted 52g", "Lays", "Chips", "2005", 5, 18.1, "PAC", "CTN", 48, 96),
    laysMasala: await P("LAY-MM-52", "Lays Magic Masala 52g", "Lays", "Chips", "2005", 5, 18.1, "PAC", "CTN", 48, 96),
    bingo: await P("BNG-MA-66", "Bingo Mad Angles 66g", "Bingo", "Snacks", "2106", 5, 18.1, "PAC", "CTN", 60, 120),
    parleG: await P("PRL-G-250", "Parle-G 250g", "Parle", "Biscuits", "1905", 5, 22.6, "PAC", "CTN", 40, 80),
    goodDay: await P("BRT-GD-200", "Britannia Good Day Cashew 200g", "Britannia", "Biscuits", "1905", 5, 36.5, "PAC", "CTN", 36, 72),
    dairyMilk: await P("CDB-DM-50", "Cadbury Dairy Milk 50g", "Cadbury", "Chocolates", "1806", 5, 36.5, "PCS", "BOX", 96, 96),
    kitkat: await P("NST-KK-37", "Nestle KitKat 4 Finger 37g", "Nestle", "Chocolates", "1806", 5, 27.4, "PCS", "BOX", 96, 96),
    lux: await P("LUX-ST-100", "Lux Soft Touch Soap 100g", "Lux", "Soaps", "3401", 5, 33.0, "PCS", "CTN", 72, 72),
    dettol: await P("DTL-OR-125", "Dettol Original Soap 125g", "Dettol", "Soaps", "3401", 5, 49.5, "PCS", "CTN", 72, 72),
    nivea: await P("NIV-BL-200", "Nivea Body Lotion Nourishing 200ml", "Nivea", "Lotions & creams", "3304", 18, 205.0, "BTL", "CTN", 24, 12),
    vaseline: await P("VSL-IC-300", "Vaseline Intensive Care Deep Moisture 300ml", "Vaseline", "Lotions & creams", "3304", 18, 260.0, "BTL", "CTN", 24, 12),
  };

  const party = (name: string, type: "CUSTOMER" | "SUPPLIER", phone: string, creditLimit = 0, stateCode?: string) =>
    db.party.create({ data: { businessId: business.id, name, type, phone, creditLimit: creditLimit * 100, stateCode } });

  const pepsico = await party("PepsiCo India (Lays)", "SUPPLIER", "9100000001");
  const itc = await party("ITC Foods (Bingo)", "SUPPLIER", "9100000002");
  const hul = await party("HUL Super Stockist", "SUPPLIER", "9100000003");
  const mondelez = await party("Mondelez Stockist", "SUPPLIER", "9100000004", 0, "37");
  const ganesh = await party("Ganesh Kirana Store", "CUSTOMER", "9200000001", 50000);
  const balaji = await party("Balaji Supermarket", "CUSTOMER", "9200000002", 150000);
  const raju = await party("Raju General Stores", "CUSTOMER", "9200000003", 25000);
  const sai = await party("Sai Medicals & Provisions", "CUSTOMER", "9200000004");

  // qty/rate are per `unit` (default: the product's base unit). MRP is per piece.
  const line = (productId: string, batchNo: string, expiryDays: number, mrp: number, qty: number, rate: number, freeQty = 0, unit?: string) => ({
    productId, batchNo, expiry: day(expiryDays), mrp: mrp * 100, qty, freeQty, rate: Math.round(rate * 100), discountPct: 0, unit,
  });

  await createPurchase(s, { partyId: pepsico.id, number: "PEP/2611/0442", date: day(-20), lines: [
    line(products.lays.id, "LC2610A", 40, 20, 10, 643.2, 1, "CTN"),
    line(products.laysMasala.id, "LM2610B", 25, 20, 10, 643.2, 0, "CTN"),
  ] });
  await createPurchase(s, { partyId: pepsico.id, number: "PEP/2611/0519", date: day(-6), lines: [
    line(products.laysMasala.id, "LM2611C", 85, 20, 288, 13.4),
  ] });
  await createPurchase(s, { partyId: itc.id, number: "ITC-88123", date: day(-15), lines: [
    line(products.bingo.id, "BMA1125", 70, 20, 600, 13.2, 60),
  ] });
  await createPurchase(s, { partyId: hul.id, number: "HUL/7781", date: day(-12), lines: [
    line(products.lux.id, "LX0925", 600, 40, 2, 1944, 0, "CTN"),
    line(products.vaseline.id, "VS0825", 500, 310, 48, 212),
    line(products.dettol.id, "DT1025", 700, 55, 144, 38),
    line(products.nivea.id, "NV0725", 45, 245, 24, 168),
  ] });
  await createPurchase(s, { partyId: mondelez.id, number: "MDZ-55120", date: day(-10), lines: [
    line(products.dairyMilk.id, "DM1125", 150, 40, 384, 27.5),
    line(products.kitkat.id, "KK1025", 20, 30, 192, 20.5),
  ] });
  await createPurchase(s, { partyId: itc.id, number: "ITC-88401", date: day(-8), lines: [
    line(products.parleG.id, "PG1125", 160, 25, 400, 17.2),
    line(products.goodDay.id, "GD1125", 140, 40, 216, 27.6),
  ] });

  const sl = (productId: string, qty: number, rupees: number, freeQty = 0, discountPct = 0, unit?: string) => ({
    productId, qty, freeQty, rate: Math.round(rupees * 100), discountPct, unit,
  });

  await createSale(s, { partyId: balaji.id, date: day(-9), lines: [
    sl(products.lays.id, 4, 868.8, 0, 0, "CTN"), sl(products.laysMasala.id, 192, 18.1), sl(products.dairyMilk.id, 1, 3504, 0, 0, "BOX"), sl(products.lux.id, 24, 33),
  ] });
  await createSale(s, { partyId: ganesh.id, date: day(-7), lines: [
    sl(products.bingo.id, 120, 17, 12), sl(products.parleG.id, 80, 21), sl(products.dettol.id, 48, 46),
  ] });
  await createSale(s, { partyId: raju.id, date: day(-5), lines: [
    sl(products.kitkat.id, 96, 25.5), sl(products.goodDay.id, 36, 34), sl(products.nivea.id, 6, 205),
  ] });
  await createSale(s, { partyId: sai.id, date: day(-3), lines: [
    sl(products.vaseline.id, 12, 260), sl(products.nivea.id, 6, 205), sl(products.dettol.id, 48, 45, 0, 2),
  ] });
  await createSale(s, { partyId: balaji.id, date: day(-1), lines: [
    sl(products.laysMasala.id, 240, 17), sl(products.bingo.id, 180, 17), sl(products.parleG.id, 120, 20.5),
  ] });
  await createSale(s, { partyId: ganesh.id, date: day(0), lines: [
    sl(products.lays.id, 96, 17), sl(products.dairyMilk.id, 48, 34),
  ] });

  await recordPayment(s, { partyId: balaji.id, direction: "IN", amount: 1500000, mode: "UPI", reference: "UTR4471", date: day(-4) });
  await recordPayment(s, { partyId: ganesh.id, direction: "IN", amount: 300000, mode: "CASH", date: day(-2) });
  await recordPayment(s, { partyId: pepsico.id, direction: "OUT", amount: 900000, mode: "BANK", reference: "NEFT-88213", date: day(-3) });
  await recordPayment(s, { partyId: hul.id, direction: "OUT", amount: 2000000, mode: "BANK", reference: "NEFT-88240", date: day(-1) });

  console.log("Seeded demo business. Login: demo@lekka.test / demo12345");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
