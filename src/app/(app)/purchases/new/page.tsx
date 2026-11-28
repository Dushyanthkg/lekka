import { InvoiceForm } from "@/components/invoice-form";
import { PageHeader } from "@/components/ui";
import { invoiceFormData } from "@/lib/invoice-data";
import { todayISO } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function NewPurchasePage() {
  const s = await requireSession();
  const data = await invoiceFormData(s.businessId, "PURCHASE");
  return (
    <>
      <PageHeader title="New purchase" subtitle="Stock arriving from a supplier" />
      <InvoiceForm kind="PURCHASE" today={todayISO()} {...data} />
    </>
  );
}
