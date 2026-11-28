import { InvoiceForm } from "@/components/invoice-form";
import { PageHeader } from "@/components/ui";
import { invoiceFormData } from "@/lib/invoice-data";
import { todayISO } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function NewSalePage() {
  const s = await requireSession();
  const data = await invoiceFormData(s.businessId, "SALE");
  return (
    <>
      <PageHeader title="New sales invoice" subtitle="Stock is taken from the batch expiring first" />
      <InvoiceForm kind="SALE" today={todayISO()} {...data} />
    </>
  );
}
