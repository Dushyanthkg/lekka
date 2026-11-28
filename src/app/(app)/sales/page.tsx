import { InvoiceList } from "@/components/invoice-list";
import { LinkButton, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/session";

export default async function SalesPage() {
  const s = await requireSession();
  return (
    <>
      <PageHeader title="Sales" subtitle="GST invoices to retailers" action={<LinkButton href="/sales/new">+ New invoice</LinkButton>} />
      <InvoiceList businessId={s.businessId} kind="SALE" />
    </>
  );
}
