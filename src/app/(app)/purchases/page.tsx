import { InvoiceList } from "@/components/invoice-list";
import { LinkButton, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/session";

export default async function PurchasesPage() {
  const s = await requireSession();
  return (
    <>
      <PageHeader title="Purchases" subtitle="Stock bought from companies and suppliers" action={<LinkButton href="/purchases/new">+ New purchase</LinkButton>} />
      <InvoiceList businessId={s.businessId} kind="PURCHASE" />
    </>
  );
}
