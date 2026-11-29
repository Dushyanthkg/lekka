import { describe, expect, it } from "vitest";
import { calcInvoice, calcLine } from "@/lib/gst";

describe("GST maths (all money in paise)", () => {
  it("applies discount before GST and rounds to whole paise", () => {
    // 3 × ₹33.33 = ₹99.99, 10% off = ₹89.991 → 8999 paise, 5% GST = 449.95 → 450
    expect(calcLine({ qty: 3, rate: 3333, discountPct: 10, gstRate: 5 })).toEqual({ taxable: 8999, tax: 450, amount: 9449 });
  });

  it("splits tax into CGST + SGST within the state, never losing a paisa", () => {
    const t = calcInvoice([{ qty: 1, rate: 1001, discountPct: 0, gstRate: 5 }], false); // tax = 50.05 → 50
    expect(t.cgst + t.sgst).toBe(50);
    expect(t.igst).toBe(0);
  });

  it("uses IGST for another state", () => {
    const t = calcInvoice([{ qty: 10, rate: 10000, discountPct: 0, gstRate: 18 }], true);
    expect(t).toMatchObject({ taxable: 100000, cgst: 0, sgst: 0, igst: 18000, total: 118000, roundOff: 0 });
  });

  it("rounds the bill total to the nearest rupee and records the round-off", () => {
    const t = calcInvoice([{ qty: 1, rate: 1049, discountPct: 0, gstRate: 5 }], false); // 1049 + 52 = 1101
    expect(t.total).toBe(1100);
    expect(t.roundOff).toBe(-1);
  });
});
