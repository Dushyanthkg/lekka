import { ProductForm } from "@/components/forms";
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
      <ProductForm />
      <Table head={["Product", "Category", "GST", "Selling rate", "In stock", ""]}>
        {products.length === 0 && <Empty>No products yet. Add your first product above.</Empty>}
        {products.map((p) => {
          const qty = stock.get(p.id) ?? 0;
          const low = qty <= p.reorderLevel;
          return (
            <tr key={p.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <div className="font-medium">{p.name}</div>
                <div className="text-xs text-slate-500">
                  {p.brand} {p.hsn && `· HSN ${p.hsn}`} {p.packSize > 1 && `· ${p.packSize}/case`}
                </div>
              </td>
              <td className="px-4 py-3 text-slate-600">{p.category}</td>
              <td className="px-4 py-3">{p.gstRate}%</td>
              <td className="px-4 py-3 tabular-nums">{formatINR(p.salePrice)}</td>
              <td className="px-4 py-3 tabular-nums">
                {qty} {p.unit}
                {p.packSize > 1 && qty > 0 && (
                  <span className="text-xs text-slate-500">
                    {" "}
                    ({Math.floor(qty / p.packSize)} cs + {qty % p.packSize})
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
