"use client";

import { useActionState, useState } from "react";
import { saveSaleReturn } from "@/app/actions/data";
import { Button, Card, ErrorNote, Field, Input, Table, inputClass } from "@/components/ui";
import { formatINR } from "@/lib/money";

type L = {
  id: string;
  name: string;
  unit: string;
  billed: string;
  sold: number;
  returned: number;
  remaining: number;
  taxable: number;
  tax: number;
  gstRate: number;
  creditedTaxable: number;
  creditedTax: number;
};
type Cond = "GOOD" | "DAMAGED" | "EXPIRED";

// Same formula as the server (creditFor), for the live preview only.
function preview(l: L, units: number) {
  if (!units) return 0;
  if (units === l.remaining) return l.taxable - l.creditedTaxable + (l.tax - l.creditedTax);
  const taxable = Math.round((l.taxable * units) / l.sold);
  return taxable + Math.round((taxable * l.gstRate) / 100);
}

export function ReturnForm({ saleId, lines, today }: { saleId: string; lines: L[]; today: string }) {
  const [state, action, pending] = useActionState(saveSaleReturn.bind(null, saleId), undefined);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [cond, setCond] = useState<Record<string, Cond>>({});

  const units = (l: L) => Math.min(Math.max(0, Math.floor(Number(qty[l.id]) || 0)), l.remaining);
  const total = lines.reduce((a, l) => a + preview(l, units(l)), 0);
  const any = lines.some((l) => units(l) > 0);
  const payload = JSON.stringify({
    date,
    note,
    lines: lines.filter((l) => units(l) > 0).map((l) => ({ saleItemId: l.id, units: units(l), condition: cond[l.id] ?? "GOOD" })),
  });

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="payload" value={payload} />
      <ErrorNote error={state?.error} />
      <Table head={["Item", "Billed", "Can return", "Returning", "Condition", "Credit"]}>
        {lines.map((l) => {
          const over = (Number(qty[l.id]) || 0) > l.remaining;
          return (
            <tr key={l.id} className={l.remaining === 0 ? "text-slate-400" : ""}>
              <td className="px-4 py-3 font-medium">{l.name}</td>
              <td className="px-4 py-3 text-slate-600">
                {l.billed}
                {l.returned > 0 && <div className="text-xs text-slate-500">{l.returned} {l.unit} returned earlier</div>}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {l.remaining} {l.unit}
              </td>
              <td className="px-4 py-3">
                {l.remaining > 0 ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      max={l.remaining}
                      step="1"
                      className={`${inputClass} w-24 ${over ? "border-rose-400" : ""}`}
                      value={qty[l.id] ?? ""}
                      onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                    />
                    <span className="text-xs text-slate-500">{l.unit}</span>
                    <button type="button" className="text-xs text-emerald-700 hover:underline" onClick={() => setQty((q) => ({ ...q, [l.id]: String(l.remaining) }))}>
                      All
                    </button>
                  </div>
                ) : (
                  "Fully returned"
                )}
                {over && <div className="mt-1 text-xs text-rose-600">Max {l.remaining}</div>}
              </td>
              <td className="px-4 py-3">
                {l.remaining > 0 && (
                  <select
                    className={`${inputClass} w-44`}
                    value={cond[l.id] ?? "GOOD"}
                    onChange={(e) => setCond((c) => ({ ...c, [l.id]: e.target.value as Cond }))}
                  >
                    <option value="GOOD">Good: back to stock</option>
                    <option value="DAMAGED">Damaged: write off</option>
                    <option value="EXPIRED">Expired: write off</option>
                  </select>
                )}
              </td>
              <td className="px-4 py-3 tabular-nums">{units(l) ? formatINR(preview(l, units(l))) : ""}</td>
            </tr>
          );
        })}
      </Table>

      <Card className="grid gap-4 p-5 sm:grid-cols-3">
        <Field label="Return date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Reason / note (optional)" className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Torn packets, near expiry" />
        </Field>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Credit to customer: <span className="text-lg font-semibold text-slate-900">≈ {formatINR(Math.round(total / 100) * 100)}</span>
          <span className="block text-xs text-slate-500">Taken off what they owe. Damaged/expired goods are recorded as stock lost.</span>
        </p>
        <Button disabled={pending || !any}>{pending ? "Saving…" : "Save credit note"}</Button>
      </div>
    </form>
  );
}
