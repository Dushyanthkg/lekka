// GST maths for one invoice line and for a whole invoice. Pure functions — easy to unit test.

export const GST_RATES = [0, 5, 18, 40] as const; // GST 2.0 (from 22 Sep 2025)

export const INDIAN_STATES: { code: string; name: string }[] = [
  ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"],
  ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"],
  ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"],
  ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"],
  ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"],
  ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"], ["24", "Gujarat"],
  ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"], ["29", "Karnataka"],
  ["30", "Goa"], ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"],
  ["34", "Puducherry"], ["35", "Andaman & Nicobar"], ["36", "Telangana"],
  ["37", "Andhra Pradesh"], ["38", "Ladakh"],
].map(([code, name]) => ({ code, name }));

export function stateName(code?: string | null) {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? "";
}

export type LineInput = {
  qty: number; // charged quantity
  rate: number; // paise per unit, excl. GST
  discountPct: number;
  gstRate: number;
};

export function calcLine(l: LineInput) {
  const gross = l.qty * l.rate;
  const taxable = Math.round(gross * (1 - l.discountPct / 100));
  const tax = Math.round((taxable * l.gstRate) / 100);
  return { taxable, tax, amount: taxable + tax };
}

export function calcInvoice(lines: LineInput[], interState: boolean) {
  let taxable = 0;
  let tax = 0;
  for (const l of lines) {
    const c = calcLine(l);
    taxable += c.taxable;
    tax += c.tax;
  }
  const cgst = interState ? 0 : Math.floor(tax / 2);
  const sgst = interState ? 0 : tax - cgst;
  const igst = interState ? tax : 0;
  const exact = taxable + tax;
  const total = Math.round(exact / 100) * 100; // round to nearest rupee
  return { taxable, cgst, sgst, igst, roundOff: total - exact, total };
}
