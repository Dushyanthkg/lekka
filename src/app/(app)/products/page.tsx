import { ProductForm } from "@/components/product-form";
import Link from "next/link";
import { Badge, Empty, LinkButton, PageHeader, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { stockByProduct } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function ProductsPage(props: PageProps<"/products">) {
  const { updated } = await props.searchParams;
  const s = await requireSession();
  const canEdit = s.role !== "STAFF";
  const [products, stock] = await Promise.all([
    db.product.findMany({ where: { businessId: s.businessId }, orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }] }),
    stockByProduct(s.businessId),
  ]);

  return (
    <>
      <PageHeader
        title="Products"
        subtitle={`${products.filter((p) => p.active).length} items in your catalogue${
          products.some((p) => !p.active) ? ` · ${products.filter((p) => !p.active).length} stopped` : ""
        }`}
        action={
          canEdit ? (
            <LinkButton href="/products/tidy" variant="secondary">
              Tidy brands &amp; categories
            </LinkButton>
          ) : undefined
        }
      />
      {typeof updated === "string" && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Updated &ldquo;{updated}&rdquo; ✓ New bills will use the new details.
        </div>
      )}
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
            <tr key={p.id} className={`hover:bg-slate-50 ${p.active ? "" : "opacity-50"}`}>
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
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-3">
                  {!p.active && <Badge>Stopped</Badge>}
                  {p.active && low && <Badge tone={qty === 0 ? "bad" : "warn"}>{qty === 0 ? "Out of stock" : "Low"}</Badge>}
                  {canEdit && (
                    <Link href={`/products/${p.id}/edit`} className="text-sm font-medium text-emerald-700 hover:underline">
                      Edit
                    </Link>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
