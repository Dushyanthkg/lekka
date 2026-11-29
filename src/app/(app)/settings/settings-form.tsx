"use client";

import { useActionState, useState } from "react";
import { saveSettings } from "@/app/actions/data";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { INDIAN_STATES } from "@/lib/gst";

type Values = Record<
  | "name" | "gstin" | "stateCode" | "address" | "phone" | "email" | "invoicePrefix" | "creditNotePrefix"
  | "bankName" | "bankAccount" | "bankIfsc" | "upiId" | "invoiceTerms",
  string
>;

export function SettingsForm({ initial, nextInvoiceNo, nextCreditNoteNo }: { initial: Values; nextInvoiceNo: number; nextCreditNoteNo: number }) {
  const [state, action, pending] = useActionState(saveSettings, undefined);
  const [v, setV] = useState(initial);
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const pad = (n: number) => String(n).padStart(5, "0");
  const stateChanged = v.stateCode !== initial.stateCode;

  return (
    <form action={action} className="space-y-6">
      {state?.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Settings saved ✓</p>}
      <ErrorNote error={state?.error} />

      <Card className="p-5">
        <h2 className="mb-4 font-semibold">Business</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" className="sm:col-span-2">
            <Input name="name" value={v.name} onChange={set("name")} required />
          </Field>
          <Field label="GSTIN" hint="Your state is taken from the first two digits">
            <Input
              name="gstin"
              value={v.gstin}
              maxLength={15}
              className="uppercase"
              onChange={(e) => {
                const g = e.target.value.toUpperCase();
                setV((x) => ({ ...x, gstin: g, ...(INDIAN_STATES.some((s) => s.code === g.slice(0, 2)) ? { stateCode: g.slice(0, 2) } : {}) }));
              }}
            />
          </Field>
          <Field label="State" hint={stateChanged ? "Applies to new bills only. Old bills keep their tax split." : "Decides CGST+SGST or IGST on bills"}>
            <Select name="stateCode" value={v.stateCode} onChange={set("stateCode")}>
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <textarea name="address" value={v.address} onChange={set("address")} rows={2} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </Field>
          <Field label="Phone">
            <Input name="phone" value={v.phone} onChange={set("phone")} inputMode="tel" />
          </Field>
          <Field label="Email (shown on invoices)">
            <Input name="email" type="email" value={v.email} onChange={set("email")} />
          </Field>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-4 font-semibold">Invoice numbering</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Invoice prefix" hint={`Next invoice: ${v.invoicePrefix}${pad(nextInvoiceNo)}`}>
            <Input name="invoicePrefix" value={v.invoicePrefix} onChange={set("invoicePrefix")} placeholder="e.g. SLD/26-27/" />
          </Field>
          <Field label="Credit note prefix (returns)" hint={`Next credit note: ${v.creditNotePrefix}${pad(nextCreditNoteNo)}`}>
            <Input name="creditNotePrefix" value={v.creditNotePrefix} onChange={set("creditNotePrefix")} />
          </Field>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-1 font-semibold">Payment details on invoices</h2>
        <p className="mb-4 text-sm text-slate-500">Shown at the bottom of every invoice so shops know where to pay.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bank name">
            <Input name="bankName" value={v.bankName} onChange={set("bankName")} />
          </Field>
          <Field label="Account number">
            <Input name="bankAccount" value={v.bankAccount} onChange={set("bankAccount")} inputMode="numeric" />
          </Field>
          <Field label="IFSC">
            <Input name="bankIfsc" value={v.bankIfsc} onChange={set("bankIfsc")} className="uppercase" maxLength={11} />
          </Field>
          <Field label="UPI ID">
            <Input name="upiId" value={v.upiId} onChange={set("upiId")} placeholder="name@okhdfcbank" />
          </Field>
          <Field label="Terms printed on invoices" className="sm:col-span-2">
            <textarea
              name="invoiceTerms"
              value={v.invoiceTerms}
              onChange={set("invoiceTerms")}
              rows={3}
              placeholder={"Goods once sold will not be taken back without prior approval.\nPayment due within 15 days."}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </Field>
        </div>
      </Card>

      <Button disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}
