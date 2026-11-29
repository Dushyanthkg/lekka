import { InvoiceList } from "@/components/invoice-list";
import { PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/session";

export default async function ReturnsPage() {
  const s = await requireSession();
  return (
    <>
      <PageHeader title="Returns" subtitle="Credit notes for goods customers sent back. To add one, open the sale invoice and click “Return goods”." />
      <InvoiceList businessId={s.businessId} kind="SALE_RETURN" />
    </>
  );
}
