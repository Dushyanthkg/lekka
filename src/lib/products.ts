import "server-only";
import { db } from "@/lib/db";
import { normalizeName } from "@/lib/names";
import { BusinessError } from "@/lib/services/invoices";
import type { Session } from "@/lib/session";

type Field = "brand" | "category";

/** The business's distinct values for a field, with how many products use each. */
export async function labelCounts(businessId: string, field: Field) {
  const rows = await db.product.groupBy({
    by: [field],
    where: { businessId, [field]: { not: null } },
    _count: { _all: true },
  });
  return rows
    .map((r) => ({ name: r[field] as string, count: r._count._all }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * If the business already has this brand/category spelled differently only by
 * case, spaces or punctuation ("BRITANNIA", "britannia "), return the existing spelling.
 */
export async function canonicalLabel(businessId: string, field: Field, value: string | undefined) {
  if (!value) return value;
  const n = normalizeName(value);
  const existing = await labelCounts(businessId, field);
  const match = existing
    .filter((e) => normalizeName(e.name) === n)
    .sort((a, b) => b.count - a.count)[0];
  return match?.name ?? value.trim();
}

/** Rename (or merge into another) a brand/category on every product of the business. */
export async function renameLabel(businessId: string, field: Field, from: string, to: string) {
  const r = await db.product.updateMany({ where: { businessId, [field]: from }, data: { [field]: to.trim() } });
  return r.count;
}

// ─── Rules for changing products (kept here so they're tested) ──

export function assertManager(s: Session, what: string) {
  if (s.role === "STAFF") throw new BusinessError(`Only the owner or an admin can ${what}.`);
}

export type ProductInput = {
  code?: string;
  name: string;
  brand?: string;
  category?: string;
  hsn?: string;
  unit: string;
  caseUnit?: string;
  packSize: number;
  gstRate: number;
  salePrice: number; // paise per base unit
  reorderLevel: number;
};

/**
 * Edit a product. Bills already saved keep their own copy of rate, GST %, unit and
 * pack size, so changes only affect bills made from now on.
 * The base unit is locked once stock exists, because every stock number is counted
 * in it (changing PAC → BOX would silently re-label existing stock).
 */
export async function updateProductRecord(s: Session, productId: string, d: ProductInput) {
  assertManager(s, "edit products");
  if (d.caseUnit && d.packSize < 2) throw new BusinessError(`Enter how many ${d.unit} are in 1 ${d.caseUnit}.`);
  if (d.caseUnit === d.unit) throw new BusinessError("The bigger unit must be different from the selling unit.");

  const current = await db.product.findFirst({
    where: { id: productId, businessId: s.businessId },
    select: { unit: true, _count: { select: { batches: true } } },
  });
  if (!current) throw new BusinessError("Product not found.");
  if (current.unit !== d.unit && current._count.batches > 0)
    throw new BusinessError(
      `Stock for this product is already counted in ${current.unit}, so that can't be changed. Add a new product instead.`,
    );

  return db.product.update({
    where: { id: productId },
    data: {
      ...d,
      code: d.code ?? null,
      brand: (await canonicalLabel(s.businessId, "brand", d.brand)) ?? null,
      category: (await canonicalLabel(s.businessId, "category", d.category)) ?? null,
      hsn: d.hsn ?? null,
      caseUnit: d.caseUnit ?? null,
      packSize: d.caseUnit ? d.packSize : 1,
    },
  });
}

export async function setProductActiveRecord(s: Session, productId: string, active: boolean) {
  assertManager(s, "stop or restart products");
  const r = await db.product.updateMany({ where: { id: productId, businessId: s.businessId }, data: { active } });
  if (r.count !== 1) throw new BusinessError("Product not found.");
}

export async function renameLabelRecord(s: Session, field: Field, from: string, to: string) {
  assertManager(s, "rename brands and categories");
  if (from === to.trim()) throw new BusinessError("That's the same name.");
  return renameLabel(s.businessId, field, from, to);
}
