"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createParty, createProduct, savePayment } from "@/app/actions/data";
import type { FormState } from "@/app/actions/auth";
import { INDIAN_STATES } from "@/lib/gst";
import { Button, Card, ErrorNote, Field, Input, Select } from "./ui";

/** A card with a "+ Add" toggle that hosts a server-action form and resets after success. */
function AddPanel({
  title,
  action,
  children,
  submitLabel,
  defaultOpen = false,
}: {
  title: string;
  action: (s: FormState, f: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submitLabel: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  if (!open)
    return (
      <Button onClick={() => setOpen(true)} className="mb-6">
        + {title}
      </Button>
    );
  return (
    <Card className="mb-6 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <button onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-800">
          Close
        </button>
      </div>
      <form ref={ref} action={formAction} className="space-y-4">
        <ErrorNote error={state?.error} />
        {state?.ok && (
          <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Saved ✓</div>
        )}
        {children}
        <Button disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
      </form>
    </Card>
  );
}

export function ProductForm() {
  return (
    <AddPanel title="Add product" action={createProduct} submitLabel="Save product">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Product name" className="sm:col-span-2">
          <Input name="name" required placeholder="Lays Magic Masala 52g" />
        </Field>
        <Field label="Brand">
          <Input name="brand" placeholder="Lays" />
        </Field>
        <Field label="Category">
          <Input name="category" placeholder="Snacks" list="categories" />
          <datalist id="categories">
            {["Snacks", "Biscuits", "Chocolates", "Soaps", "Lotions", "Beverages", "Personal care"].map(
              (c) => <option key={c} value={c} />,
            )}
          </datalist>
        </Field>
        <Field label="Selling rate (₹, excl. GST)">
          <Input name="salePrice" type="number" step="0.01" min="0" required />
        </Field>
        <Field label="GST %">
          <Select name="gstRate" defaultValue="18">
            {[0, 5, 12, 18, 28].map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label="HSN code">
          <Input name="hsn" placeholder="2005" />
        </Field>
        <Field label="Unit">
          <Input name="unit" defaultValue="PCS" />
        </Field>
        <Field label="Pack size" hint="Units per case / carton">
          <Input name="packSize" type="number" min="1" defaultValue="1" />
        </Field>
        <Field label="Reorder level" hint="Alert when stock falls below">
          <Input name="reorderLevel" type="number" min="0" defaultValue="0" />
        </Field>
      </div>
    </AddPanel>
  );
}

export function PartyForm() {
  return (
    <AddPanel title="Add party" action={createParty} submitLabel="Save party">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Name" className="sm:col-span-2">
          <Input name="name" required placeholder="Ganesh Kirana Store" />
        </Field>
        <Field label="Type">
          <Select name="type" defaultValue="CUSTOMER">
            <option value="CUSTOMER">Customer (retailer)</option>
            <option value="SUPPLIER">Supplier (company)</option>
            <option value="BOTH">Both</option>
          </Select>
        </Field>
        <Field label="Phone (WhatsApp)">
          <Input name="phone" inputMode="tel" placeholder="9876543210" />
        </Field>
        <Field label="GSTIN">
          <Input name="gstin" maxLength={15} className="uppercase" />
        </Field>
        <Field label="State" hint="Different state → IGST">
          <Select name="stateCode" defaultValue="">
            <option value="">Same as my business</option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Credit limit (₹)" hint="0 = no limit">
          <Input name="creditLimit" type="number" min="0" step="1" defaultValue="0" />
        </Field>
        <Field label="Address">
          <Input name="address" />
        </Field>
        <Field label="Opening balance (₹)">
          <Input name="openingBalance" type="number" min="0" step="0.01" defaultValue="0" />
        </Field>
        <Field label="Opening balance is">
          <Select name="openingSide" defaultValue="THEY_OWE">
            <option value="THEY_OWE">They owe me</option>
            <option value="WE_OWE">I owe them</option>
          </Select>
        </Field>
      </div>
    </AddPanel>
  );
}

export function PaymentForm({
  parties,
  today,
  defaultPartyId,
  defaultDirection,
}: {
  parties: { id: string; name: string; type: string }[];
  today: string;
  defaultPartyId?: string;
  defaultDirection?: "IN" | "OUT";
}) {
  return (
    <AddPanel
      title="Record payment"
      action={savePayment}
      submitLabel="Save payment"
      defaultOpen={!!defaultPartyId}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Type">
          <Select name="direction" defaultValue={defaultDirection ?? "IN"}>
            <option value="IN">Received from customer</option>
            <option value="OUT">Paid to supplier</option>
          </Select>
        </Field>
        <Field label="Party" className="sm:col-span-2">
          <Select name="partyId" required defaultValue={defaultPartyId ?? ""}>
            <option value="" disabled>
              Choose…
            </option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount (₹)">
          <Input name="amount" type="number" step="0.01" min="0.01" required />
        </Field>
        <Field label="Mode">
          <Select name="mode" defaultValue="UPI">
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK">Bank transfer</option>
            <option value="CHEQUE">Cheque</option>
          </Select>
        </Field>
        <Field label="Reference" hint="UTR / cheque no.">
          <Input name="reference" />
        </Field>
        <Field label="Date">
          <Input name="date" type="date" defaultValue={today} required />
        </Field>
        <Field label="Note">
          <Input name="note" />
        </Field>
      </div>
    </AddPanel>
  );
}
