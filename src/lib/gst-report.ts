import "server-only";
import { db } from "@/lib/db";
import { stateName } from "@/lib/gst";

/**
 * Monthly GST working papers for the CA: GSTR-1 sections and a GSTR-3B summary.
 * All money in paise. Built only from ACTIVE documents; cancelled ones appear in the
 * document summary (Table 13) as cancelled.
 */
export type TaxSplit = { taxable: number; igst: number; cgst: number; sgst: number };
const zero = (): TaxSplit => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0 });
const add = (a: TaxSplit, b: TaxSplit) => {
  a.taxable += b.taxable;
  a.igst += b.igst;
  a.cgst += b.cgst;
  a.sgst += b.sgst;
};

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) throw new Error("Bad month");
  return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) };
}

type Item = { taxable: number; tax: number; gstRate: number; qty: number; freeQty: number; unitFactor: number; product: { hsn: string | null; unit: string; name: string } };

/** Split one document's items by GST rate; CGST/SGST halves are split per rate group. */
function byRate(items: Item[], interState: boolean) {
  const groups = new Map<number, TaxSplit>();
  for (const it of items) {
    const g = groups.get(it.gstRate) ?? zero();
    g.taxable += it.taxable;
    g.igst += it.tax; // re-split below
    groups.set(it.gstRate, g);
  }
  for (const g of groups.values()) {
    const tax = g.igst;
    g.igst = interState ? tax : 0;
    g.cgst = interState ? 0 : Math.floor(tax / 2);
    g.sgst = interState ? 0 : tax - Math.floor(tax / 2);
  }
  return [...groups].map(([rate, t]) => ({ rate, ...t }));
}

export async function gstMonth(businessId: string, month: string) {
  const { start, end } = monthRange(month);
  const biz = await db.business.findUniqueOrThrow({ where: { id: businessId } });
  const docs = await db.invoice.findMany({
    where: { businessId, date: { gte: start, lt: end } },
    include: {
      party: { select: { name: true, gstin: true, stateCode: true } },
      items: { include: { product: { select: { hsn: true, unit: true, name: true } } } },
      returnOf: { select: { number: true, date: true } },
    },
    orderBy: [{ date: "asc" }, { number: "asc" }],
  });
  const active = docs.filter((d) => d.status === "ACTIVE");
  const pos = (d: (typeof docs)[number]) => d.party.stateCode ?? (d.interState ? null : biz.stateCode) ?? biz.stateCode;

  // ── GSTR-1 Table 4: B2B invoices (buyer has a GSTIN), one row per invoice per rate
  const b2b = active
    .filter((d) => d.kind === "SALE" && d.party.gstin)
    .flatMap((d) =>
      byRate(d.items, d.interState).map((r) => ({
        gstin: d.party.gstin!, name: d.party.name, number: d.number, date: d.date, value: d.total,
        pos: pos(d), ...r,
      })),
    );

  // ── Table 7: B2C (unregistered buyers), summed by place of supply and rate
  const b2cMap = new Map<string, { pos: string; rate: number } & TaxSplit>();
  for (const d of active.filter((x) => x.kind === "SALE" && !x.party.gstin))
    for (const r of byRate(d.items, d.interState)) {
      const k = `${pos(d)}|${r.rate}`;
      const row = b2cMap.get(k) ?? { pos: pos(d), rate: r.rate, ...zero() };
      add(row, r);
      b2cMap.set(k, row);
    }
  const b2c = [...b2cMap.values()].sort((a, b) => a.pos.localeCompare(b.pos) || a.rate - b.rate);

  // ── Table 9B: credit notes (registered = CDNR, unregistered = CDNUR)
  const creditNotes = active
    .filter((d) => d.kind === "SALE_RETURN")
    .flatMap((d) =>
      byRate(d.items, d.interState).map((r) => ({
        gstin: d.party.gstin, name: d.party.name, number: d.number, date: d.date, value: d.total,
        against: d.returnOf?.number ?? "", againstDate: d.returnOf?.date ?? null, pos: pos(d), ...r,
      })),
    );

  // ── Table 12: HSN summary, B2B and B2C separately (credit notes reduce them)
  const hsnMap = new Map<string, { type: "B2B" | "B2C"; hsn: string; uqc: string; rate: number; qty: number } & TaxSplit>();
  for (const d of active.filter((x) => x.kind === "SALE" || x.kind === "SALE_RETURN")) {
    const sign = d.kind === "SALE" ? 1 : -1;
    const type = d.party.gstin ? "B2B" : "B2C";
    for (const it of d.items) {
      const hsn = it.product.hsn ?? "";
      const k = `${type}|${hsn}|${it.product.unit}|${it.gstRate}`;
      const row = hsnMap.get(k) ?? { type, hsn, uqc: it.product.unit, rate: it.gstRate, qty: 0, ...zero() };
      const half = Math.floor(it.tax / 2);
      row.qty += sign * (it.qty + it.freeQty) * it.unitFactor;
      add(row, {
        taxable: sign * it.taxable,
        igst: sign * (d.interState ? it.tax : 0),
        cgst: sign * (d.interState ? 0 : half),
        sgst: sign * (d.interState ? 0 : it.tax - half),
      });
      hsnMap.set(k, row);
    }
  }
  const hsn = [...hsnMap.values()].sort((a, b) => a.type.localeCompare(b.type) || a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
  const missingHsn = hsn.filter((h) => !h.hsn).length;

  // ── Table 13: documents issued
  const docSummary = (["SALE", "SALE_RETURN"] as const).map((kind) => {
    const list = docs.filter((d) => d.kind === kind);
    return {
      kind: kind === "SALE" ? "Invoices for outward supply" : "Credit notes",
      from: list[0]?.number ?? "",
      to: list.at(-1)?.number ?? "",
      total: list.length,
      cancelled: list.filter((d) => d.status === "CANCELLED").length,
    };
  });

  // ── Purchases (input tax credit), one row per bill
  const purchases = active
    .filter((d) => d.kind === "PURCHASE")
    .map((d) => ({
      gstin: d.party.gstin, name: d.party.name, number: d.number, date: d.date, value: d.total,
      taxable: d.taxable, igst: d.igst, cgst: d.cgst, sgst: d.sgst,
    }));

  // ── GSTR-3B style summary
  const outward = zero();
  for (const r of [...b2b, ...b2c]) add(outward, r);
  for (const r of creditNotes) add(outward, { taxable: -r.taxable, igst: -r.igst, cgst: -r.cgst, sgst: -r.sgst });
  const itc = zero();
  for (const p of purchases.filter((x) => x.gstin)) add(itc, p);
  const itcUnregistered = purchases.filter((x) => !x.gstin).length;

  return {
    business: { name: biz.name, gstin: biz.gstin, state: biz.stateCode },
    month, start, end,
    b2b, b2c, creditNotes, hsn, missingHsn, docSummary, purchases,
    summary: { outward, itc, itcUnregistered, net: { igst: outward.igst - itc.igst, cgst: outward.cgst - itc.cgst, sgst: outward.sgst - itc.sgst } },
  };
}

// ── CSV export ──────────────────────────────────────────────────

const rupees = (p: number) => (p / 100).toFixed(2);
const d8 = (d: Date | null) => (d ? `${String(d.getDate()).padStart(2, "0")}-${d.toLocaleString("en-GB", { month: "short" })}-${d.getFullYear()}` : "");
const posLabel = (code: string) => `${code}-${stateName(code)}`;

function csv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\r\n");
}

export const SECTIONS = ["b2b", "b2c", "cdn", "hsn", "docs", "purchases"] as const;
export type Section = (typeof SECTIONS)[number];

export function toCsv(r: Awaited<ReturnType<typeof gstMonth>>, section: Section) {
  switch (section) {
    case "b2b":
      return csv([
        ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Rate", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax"],
        ...r.b2b.map((x) => [x.gstin, x.name, x.number, d8(x.date), rupees(x.value), posLabel(x.pos), x.rate, rupees(x.taxable), rupees(x.igst), rupees(x.cgst), rupees(x.sgst)]),
      ]);
    case "b2c":
      return csv([
        ["Place Of Supply", "Rate", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax"],
        ...r.b2c.map((x) => [posLabel(x.pos), x.rate, rupees(x.taxable), rupees(x.igst), rupees(x.cgst), rupees(x.sgst)]),
      ]);
    case "cdn":
      return csv([
        ["GSTIN/UIN of Recipient", "Receiver Name", "Note Number", "Note Date", "Original Invoice", "Original Invoice Date", "Note Value", "Place Of Supply", "Rate", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax"],
        ...r.creditNotes.map((x) => [x.gstin ?? "Unregistered", x.name, x.number, d8(x.date), x.against, d8(x.againstDate), rupees(x.value), posLabel(x.pos), x.rate, rupees(x.taxable), rupees(x.igst), rupees(x.cgst), rupees(x.sgst)]),
      ]);
    case "hsn":
      return csv([
        ["Type", "HSN", "UQC", "Total Quantity", "Rate", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax"],
        ...r.hsn.map((x) => [x.type, x.hsn || "MISSING", x.uqc, x.qty, x.rate, rupees(x.taxable), rupees(x.igst), rupees(x.cgst), rupees(x.sgst)]),
      ]);
    case "docs":
      return csv([
        ["Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled"],
        ...r.docSummary.map((x) => [x.kind, x.from, x.to, x.total, x.cancelled]),
      ]);
    case "purchases":
      return csv([
        ["Supplier GSTIN", "Supplier Name", "Bill Number", "Bill Date", "Bill Value", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax"],
        ...r.purchases.map((x) => [x.gstin ?? "Unregistered", x.name, x.number, d8(x.date), rupees(x.value), rupees(x.taxable), rupees(x.igst), rupees(x.cgst), rupees(x.sgst)]),
      ]);
  }
}
