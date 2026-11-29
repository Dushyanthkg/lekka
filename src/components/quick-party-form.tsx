"use client";

import { useState, useTransition } from "react";
import { quickAddParty, type QuickPartyResult } from "@/app/actions/data";
import { INDIAN_STATES } from "@/lib/gst";
import { Button, ErrorNote, Field, Input, Select } from "./ui";

type Created = NonNullable<QuickPartyResult["party"]>;

/** Small inline form to add a supplier/customer without leaving the bill. */
export function QuickPartyForm({
  type,
  initialName,
  defaultState,
  onCreated,
  onCancel,
}: {
  type: "CUSTOMER" | "SUPPLIER";
  initialName: string;
  defaultState: string;
  onCreated: (p: Created) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState(defaultState);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const label = type === "SUPPLIER" ? "supplier" : "customer";

  const save = () =>
    start(async () => {
      const r = await quickAddParty({ name, type, phone, gstin, stateCode });
      if (r.party) onCreated(r.party);
      else setError(r.error);
    });

  return (
    // Not a <form>: it sits inside the bill's form, and nested forms aren't allowed.
    <div
      className="mt-2 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault(); // don't submit the whole bill
          save();
        }
      }}
    >
      <div className="text-sm font-medium text-slate-800">New {label}</div>
      <ErrorNote error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Phone (optional)">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </Field>
        <Field label="GSTIN (optional)" hint="Fills the state automatically">
          <Input
            value={gstin}
            maxLength={15}
            className="uppercase"
            onChange={(e) => {
              const g = e.target.value.toUpperCase();
              setGstin(g);
              if (/^[0-9]{2}/.test(g) && INDIAN_STATES.some((s) => s.code === g.slice(0, 2))) setStateCode(g.slice(0, 2));
            }}
          />
        </Field>
        <Field label="State" hint="Decides CGST+SGST or IGST" className="sm:col-span-2">
          <Select value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
            <option value="">Not known</option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button type="button" onClick={save} disabled={pending || !name.trim()}>
          {pending ? "Saving…" : `Save ${label}`}
        </Button>
        <button type="button" onClick={onCancel} className="text-sm text-slate-500 hover:text-slate-800">
          Cancel
        </button>
      </div>
      <p className="text-xs text-slate-500">Add address, credit limit or opening balance later on the Parties page.</p>
    </div>
  );
}
