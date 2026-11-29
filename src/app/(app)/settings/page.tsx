import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { SettingsForm } from "./settings-form";
import { SettingsTabs } from "./tabs";

export default async function SettingsPage() {
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/dashboard");
  const b = await db.business.findUniqueOrThrow({ where: { id: s.businessId } });
  return (
    <>
      <PageHeader title="Settings" subtitle="Your business details, printed on every invoice" />
      <SettingsTabs active="business" />
      <SettingsForm
        initial={{
          name: b.name,
          gstin: b.gstin ?? "",
          stateCode: b.stateCode,
          address: b.address ?? "",
          phone: b.phone ?? "",
          email: b.email ?? "",
          invoicePrefix: b.invoicePrefix,
          creditNotePrefix: b.creditNotePrefix,
          bankName: b.bankName ?? "",
          bankAccount: b.bankAccount ?? "",
          bankIfsc: b.bankIfsc ?? "",
          upiId: b.upiId ?? "",
          invoiceTerms: b.invoiceTerms ?? "",
        }}
        nextInvoiceNo={b.nextSaleNo}
        nextCreditNoteNo={b.nextReturnNo}
      />
    </>
  );
}
