import { notFound, redirect } from "next/navigation";
import { AdjustForm } from "@/components/adjust-form";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default async function AdjustStockPage({ params }: PageProps<"/reports/stock/adjust/[batchId]">) {
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/reports/stock");
  const { batchId } = await params;
  const batch = await db.batch.findFirst({
    where: { id: batchId, businessId: s.businessId },
    include: { product: true },
  });
  if (!batch) notFound();

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Adjust stock"
        subtitle={`${batch.product.name} · Batch ${batch.batchNo}${batch.expiry ? ` · Exp ${formatDate(batch.expiry)}` : ""}`}
      />
      <AdjustForm batchId={batch.id} systemQty={batch.qtyOnHand} unit={batch.product.unit} unitCost={batch.purchasePrice} />
    </div>
  );
}
