import "server-only";
import { db } from "@/lib/db";
import { normalizeName } from "@/lib/names";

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
