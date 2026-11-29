import "server-only";
import { db } from "@/lib/db";
import { partyBalances, stockByProduct } from "@/lib/queries";

/** Data the new-invoice screens need, shaped for the client form. */
export async function invoiceFormData(businessId: string, kind: "SALE" | "PURCHASE") {
  const [business, products, parties, stock, balances] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: businessId } }),
    db.product.findMany({ where: { businessId, active: true }, orderBy: { name: "asc" } }),
    db.party.findMany({
      where: { businessId, type: { in: kind === "SALE" ? ["CUSTOMER", "BOTH"] : ["SUPPLIER", "BOTH"] } },
      orderBy: { name: "asc" },
    }),
    stockByProduct(businessId),
    partyBalances(businessId),
  ]);
  return {
    businessState: business.stateCode,
    products: products.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      gstRate: p.gstRate,
      salePrice: p.salePrice,
      unit: p.unit,
      caseUnit: p.caseUnit,
      packSize: p.packSize,
      stock: stock.get(p.id) ?? 0,
    })),
    parties: parties.map((p) => ({
      id: p.id,
      name: p.name,
      stateCode: p.stateCode,
      creditLimit: p.creditLimit,
      balance: balances.get(p.id) ?? 0,
    })),
  };
}
