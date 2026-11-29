import { notFound, redirect } from "next/navigation";
import { ProductActiveToggle } from "@/components/product-active-toggle";
import { EditProductForm } from "@/components/product-form";
import { LinkButton, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { stockByProduct } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function EditProductPage(props: PageProps<"/products/[id]/edit">) {
  const { id } = await props.params;
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/products");

  const [product, all, stock] = await Promise.all([
    db.product.findFirst({
      where: { id, businessId: s.businessId },
      include: { _count: { select: { batches: true } } },
    }),
    db.product.findMany({ where: { businessId: s.businessId }, select: { name: true, brand: true, category: true } }),
    stockByProduct(s.businessId),
  ]);
  if (!product) notFound();

  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();

  return (
    <>
      <PageHeader
        title={`Edit ${product.name}`}
        subtitle="Changes apply to new bills only"
        action={
          <LinkButton href="/products" variant="secondary">
            ← Back to products
          </LinkButton>
        }
      />
      <EditProductForm
        productId={product.id}
        unitLocked={product._count.batches > 0}
        existing={{ names: all.map((p) => p.name), brands: uniq(all.map((p) => p.brand)), categories: uniq(all.map((p) => p.category)) }}
        initial={{
          code: product.code ?? "",
          name: product.name,
          brand: product.brand ?? "",
          category: product.category ?? "",
          salePrice: String(product.salePrice / 100),
          gstRate: String(product.gstRate),
          hsn: product.hsn ?? "",
          unit: product.unit,
          caseUnit: product.caseUnit ?? "",
          packSize: String(product.packSize),
          reorderLevel: String(product.reorderLevel),
        }}
      />
      <ProductActiveToggle productId={product.id} active={product.active} stock={stock.get(product.id) ?? 0} unit={product.unit} />
    </>
  );
}
