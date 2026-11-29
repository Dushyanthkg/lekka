import { InvoiceView } from "@/components/invoice-view";

export default async function CreditNotePage({ params }: PageProps<"/returns/[id]">) {
  const { id } = await params;
  return <InvoiceView id={id} kind="SALE_RETURN" />;
}
