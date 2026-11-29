import { ProductForm } from "@/components/product-form";
import { Badge, Empty, PageHeader, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { stockByProduct } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function ProductsPage() {
  const s = await requireSession();
  const [products, stock] = await Promise.all([
    db.product.findMany({ where: { businessId: s.businessId }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    stockByProduct(s.businessId),
  ]);

  return (
    <>
      <PageHeader title="Products" subtitle={`${products.length} items in your catalogue`} />
      <ProductForm
        existing={{
          names: products.map((p) => p.name),
          brands: [...new Set(products.map((p) => p.brand).filter((b): b is string => !!b))].sort(),
          categories: [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort(),
        }}
      />
      <Table head={["Product", "Category", "GST", "Selling rate", "In stock", ""]}>
        {products.length === 0 && <Empty>No products yet. Add your first product above.</Empty>}
        {products.map((p) => {
          const qty = stock.get(p.id) ?? 0;
          const low = qty <= p.reorderLevel;
          return (
            <tr key={p.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <div className="font-medium">
                  {p.code && <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{p.code}</span>}
                  {p.name}
                </div>
                <div className="text-xs text-slate-500">
                  {[p.brand, p.hsn && `HSN ${p.hsn}`, p.caseUnit && `1 ${p.caseUnit} = ${p.packSize} ${p.unit}`].filter(Boolean).join(" · ")}
                </div>
              </td>
              <td className="px-4 py-3 text-slate-600">{p.category}</td>
              <td className="px-4 py-3">{p.gstRate}%</td>
              <td className="px-4 py-3 tabular-nums">
                {formatINR(p.salePrice)} <span className="text-xs text-slate-500">/ {p.unit}</span>
              </td>
              <td className="px-4 py-3 tabular-nums">
                {qty} {p.unit}
                {p.caseUnit && qty > 0 && (
                  <span className="text-xs text-slate-500">
                    {" "}
                    ({Math.floor(qty / p.packSize)} {p.caseUnit}
                    {qty % p.packSize ? ` + ${qty % p.packSize}` : ""})
                  </span>
                )}
              </td>
              <td className="px-4 py-3">{low && <Badge tone={qty === 0 ? "bad" : "warn"}>{qty === 0 ? "Out of stock" : "Low"}</Badge>}</td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
