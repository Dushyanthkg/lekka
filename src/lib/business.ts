import "server-only";
import { db } from "@/lib/db";
import { INDIAN_STATES } from "@/lib/gst";
import { assertManager } from "@/lib/products";
import { BusinessError } from "@/lib/services/invoices";
import type { Session } from "@/lib/session";

export type BusinessSettings = {
  name: string;
  gstin?: string;
  stateCode: string;
  address?: string;
  phone?: string;
  email?: string;
  invoicePrefix: string;
  creditNotePrefix: string;
  bankName?: string;
  bankAccount?: string;
  bankIfsc?: string;
  upiId?: string;
  invoiceTerms?: string;
};

const PREFIX = /^[A-Za-z0-9/_-]{0,16}$/;

/**
 * Changing the state or GSTIN only affects bills made from now on: each saved bill
 * keeps its own IGST/CGST split.
 */
export async function updateBusinessSettings(s: Session, d: BusinessSettings) {
  assertManager(s, "change business settings");
  const name = d.name.trim();
  if (name.length < 2) throw new BusinessError("Business name is required.");
  const gstin = d.gstin?.trim().toUpperCase() || null;
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) throw new BusinessError("GSTIN must be 15 characters.");
  // Your GSTIN's first two digits are your state; they must agree or tax splits go wrong.
  const stateCode = gstin ? gstin.slice(0, 2) : d.stateCode;
  if (!INDIAN_STATES.some((x) => x.code === stateCode)) throw new BusinessError("Choose your state.");
  if (!PREFIX.test(d.invoicePrefix) || !PREFIX.test(d.creditNotePrefix))
    throw new BusinessError("Number prefixes can use letters, digits, / - and _ (up to 16).");
  const ifsc = d.bankIfsc?.trim().toUpperCase() || null;
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new BusinessError("IFSC should look like SBIN0001234.");
  const upi = d.upiId?.trim() || null;
  if (upi && !/^[\w.-]+@[\w.-]+$/.test(upi)) throw new BusinessError("UPI ID should look like name@bank.");

  const clean = (v?: string) => v?.trim() || null;
  return db.business.update({
    where: { id: s.businessId },
    data: {
      name,
      gstin,
      stateCode,
      address: clean(d.address),
      phone: clean(d.phone),
      email: clean(d.email),
      invoicePrefix: d.invoicePrefix,
      creditNotePrefix: d.creditNotePrefix,
      bankName: clean(d.bankName),
      bankAccount: clean(d.bankAccount)?.replace(/\s/g, "") ?? null,
      bankIfsc: ifsc,
      upiId: upi,
      invoiceTerms: clean(d.invoiceTerms),
    },
  });
}
