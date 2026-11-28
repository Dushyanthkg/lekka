"use client";

import { useActionState, useState } from "react";
import { adjustStockAction } from "@/app/actions/data";
import { ADJUSTMENT_REASONS } from "@/lib/labels";
import { Button, Card, ErrorNote, Field, Input, LinkButton, Select } from "./ui";

export function AdjustForm({
  batchId,
  systemQty,
  unit,
  unitCost,
}: {
  batchId: string;
  systemQty: number;
  unit: string;
  unitCost: number; // paise
}) {
  const [state, action, pending] = useActionState(adjustStockAction, undefined);
  const [counted, setCounted] = useState("");
  const diff = counted === "" ? null : Number(counted) - systemQty;

  return (
    <Card className="p-6">
      <form action={action} className="space-y-5">
        <input type="hidden" name="batchId" value={batchId} />
        <ErrorNote error={state?.error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-sm font-medium text-slate-700">Stock in system</div>
            <div className="rounded-lg bg-slate-100 px-3 py-2 text-lg font-semibold tabular-nums">
              {systemQty} {unit}
            </div>
          </div>
          <Field label="Actual stock counted">
            <Input
              name="countedQty"
              type="number"
              min="0"
              step="1"
              required
              autoFocus
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
              className="text-lg font-semibold"
            />
          </Field>
        </div>

        {diff !== null && diff !== 0 && (
          <div
            className={`rounded-lg px-3 py-2 text-sm ${
              diff < 0 ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"
            }`}
          >
            {diff < 0 ? "Reduce" : "Increase"} stock by <b>{Math.abs(diff)} {unit}</b> (worth about ₹
            {((Math.abs(diff) * unitCost) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} at cost).
          </div>
        )}
        {diff === 0 && <div className="text-sm text-slate-500">Matches the system. Nothing to adjust.</div>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reason">
            <Select name="reason" required defaultValue="COUNT_CORRECTION">
              {ADJUSTMENT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Note (optional)">
            <Input name="note" placeholder="e.g. 2 cartons crushed in van" />
          </Field>
        </div>

        <div className="flex gap-2">
          <Button disabled={pending || diff === null || diff === 0}>
            {pending ? "Saving…" : "Save adjustment"}
          </Button>
          <LinkButton href="/reports/stock" variant="secondary">
            Back
          </LinkButton>
        </div>
        <p className="text-xs text-slate-500">
          The original purchase and sale entries are not changed. This adds a separate adjustment entry
          with your name, so you can always see what was corrected and why.
        </p>
      </form>
    </Card>
  );
}
