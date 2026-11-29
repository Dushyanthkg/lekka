import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/money";
import { todayISO } from "@/lib/queries";
import { BusinessError } from "@/lib/services/invoices";
import { returnableLines } from "@/lib/services/returns";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ReturnForm } from "./return-form";

export default async function NewReturnPage({ params }: PageProps<"/sales/[id]/return">) {
  const { id } = await params;
  const s = await requireSession();
  let data;
  try {
    data = await returnableLines(db, s.businessId, id);
  } catch (e) {
    if (e instanceof BusinessError) notFound();
    throw e;
  }
  const { sale, lines } = data;
  const party = await db.party.findUniqueOrThrow({ where: { id: sale.partyId }, select: { name: true } });

  return (
    <>
      <PageHeader
        title="Return goods"
        subtitle={`From invoice ${sale.number} · ${party.name} · ${formatDate(sale.date)}`}
        action={
          <Link href={`/sales/${sale.id}`} className="text-sm text-slate-500 hover:text-slate-800">
            ← Back to invoice
          </Link>
        }
      />
      {sale.status !== "ACTIVE" ? (
        <p className="text-sm text-rose-600">This invoice is cancelled, so nothing can be returned against it.</p>
      ) : (
        <ReturnForm
          saleId={sale.id}
          today={todayISO()}
          lines={lines.map((l) => ({
            id: l.item.id,
            name: l.item.product.name,
            unit: l.item.product.unit,
            billed: `${l.item.qty}${l.item.freeQty ? ` + ${l.item.freeQty} free` : ""} ${l.item.unit}`,
            sold: l.sold,
            returned: l.returned,
            remaining: l.remaining,
            taxable: l.item.taxable,
            tax: l.item.tax,
            gstRate: l.item.gstRate,
            creditedTaxable: l.creditedTaxable,
            creditedTax: l.creditedTax,
          }))}
        />
      )}
    </>
  );
}
