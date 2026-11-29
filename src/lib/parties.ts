import "server-only";
import { db } from "@/lib/db";
import { BusinessError } from "@/lib/services/invoices";
import type { Session } from "@/lib/session";

export type QuickPartyInput = {
  name: string;
  type: "CUSTOMER" | "SUPPLIER";
  phone?: string;
  gstin?: string;
  stateCode?: string;
};

/**
 * Add a customer/supplier straight from a bill. Refuses an exact duplicate name
 * (ignoring case and spaces) so the same shop doesn't end up with two ledgers.
 */
export async function quickCreateParty(s: Session, d: QuickPartyInput) {
  const name = d.name.trim().replace(/\s+/g, " ");
  if (!name) throw new BusinessError("Name is required.");
  const gstin = d.gstin?.trim().toUpperCase() || undefined;
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) throw new BusinessError("GSTIN must be 15 characters.");
  // The first two digits of a GSTIN are the state code.
  const stateCode = gstin ? gstin.slice(0, 2) : d.stateCode || undefined;

  const dup = await db.party.findFirst({
    where: { businessId: s.businessId, name: { equals: name, mode: "insensitive" } },
    select: { name: true, type: true },
  });
  if (dup) {
    const wrongSide = dup.type !== "BOTH" && dup.type !== d.type;
    throw new BusinessError(
      wrongSide
        ? `"${dup.name}" already exists as a ${dup.type.toLowerCase()}. Change it to "both" on the Parties page to use it here.`
        : `"${dup.name}" already exists. Pick it from the list.`,
    );
  }

  return db.party.create({
    data: { businessId: s.businessId, name, type: d.type, phone: d.phone?.trim() || null, gstin: gstin ?? null, stateCode: stateCode ?? null },
  });
}
