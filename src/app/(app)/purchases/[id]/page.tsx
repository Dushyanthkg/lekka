import { InvoiceView } from "@/components/invoice-view";

export default async function PurchaseBillPage({ params }: PageProps<"/purchases/[id]">) {
  const { id } = await params;
  return <InvoiceView id={id} kind="PURCHASE" />;
}
