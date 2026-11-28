import { InvoiceView } from "@/components/invoice-view";

export default async function SaleInvoicePage({ params }: PageProps<"/sales/[id]">) {
  const { id } = await params;
  return <InvoiceView id={id} kind="SALE" />;
}
