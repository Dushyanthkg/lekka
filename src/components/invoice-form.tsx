"use client";

import { useActionState, useMemo, useState } from "react";
import { savePurchase, saveSale } from "@/app/actions/data";
import { calcInvoice, calcLine } from "@/lib/gst";
import { formatINR, toPaise } from "@/lib/money";
import { Combobox, type ComboOption } from "./combobox";
import { QuickPartyForm } from "./quick-party-form";
import { Button, Card, ErrorNote, Field, Input, inputClass } from "./ui";

type Product = {
  id: string;
  code: string | null;
  name: string;
  gstRate: number;
  salePrice: number; // paise per base unit
  stock: number; // base units
  unit: string;
  caseUnit: string | null;
  packSize: number;
};
type Party = { id: string; name: string; stateCode: string | null; balance: number; creditLimit: number };

type Line = {
  key: number;
  productId: string;
  unit: string;
  qty: string;
  freeQty: string;
  rate: string; // rupees
  discountPct: string;
  batchNo: string;
  expiry: string;
  mrp: string;
};

let nextKey = 1;
const blank = (): Line => ({
  key: nextKey++,
  productId: "",
  unit: "",
  qty: "",
  freeQty: "",
  rate: "",
  discountPct: "",
  batchNo: "",
  expiry: "",
  mrp: "",
});

export function InvoiceForm({
  kind,
  products,
  parties,
  businessState,
  today,
}: {
  kind: "SALE" | "PURCHASE";
  products: Product[];
  parties: Party[];
  businessState: string;
  today: string;
}) {
  const isSale = kind === "SALE";
  const [state, action, pending] = useActionState(isSale ? saveSale : savePurchase, undefined);
  const [partyId, setPartyId] = useState("");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [allowOverCredit, setAllowOverCredit] = useState(false);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const productOptions: ComboOption[] = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        hint: [p.code, isSale ? `${p.stock} ${p.unit}` : null].filter(Boolean).join(" · "),
      })),
    [products, isSale],
  );
  const factor = (p: Product | undefined, unit: string) => (p && p.caseUnit && unit === p.caseUnit ? p.packSize : 1);
  // Parties added from this bill join the list without reloading the page.
  const [partyList, setPartyList] = useState(parties);
  const [addingParty, setAddingParty] = useState<string | null>(null);
  const partyOptions: ComboOption[] = useMemo(() => partyList.map((p) => ({ value: p.id, label: p.name })), [partyList]);
  const party = partyList.find((p) => p.id === partyId);
  const interState = !!party?.stateCode && party.stateCode !== businessState;

  const calc = lines
    .filter((l) => l.productId)
    .map((l) => ({
      qty: Number(l.qty) || 0,
      rate: toPaise(l.rate || 0),
      discountPct: Number(l.discountPct) || 0,
      gstRate: productMap.get(l.productId)!.gstRate,
    }));
  const totals = calcInvoice(calc, interState);
  const overLimit =
    isSale && party && party.creditLimit > 0 && party.balance + totals.total > party.creditLimit;

  const update = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function changeUnit(l: Line, p: Product, nu: string) {
    const ratio = factor(p, nu) / factor(p, l.unit);
    update(l.key, {
      unit: nu,
      rate: isSale
        ? String((p.salePrice * factor(p, nu)) / 100)
        : l.rate
          ? String(Math.round(Number(l.rate) * ratio * 100) / 100)
          : "",
    });
  }

  // A purchase line in cartons where the carton count is at least the pack size
  // (e.g. 48 CTN of a 48-pack) is very often loose units typed in the wrong unit.
  const looksLikeLoose = (l: Line, p: Product | undefined) =>
    !isSale && !!p?.caseUnit && l.unit === p.caseUnit && (Number(l.qty) || 0) >= p.packSize;
  const suspicious = lines.filter((l) => looksLikeLoose(l, productMap.get(l.productId)));

  const payload = JSON.stringify({
    partyId,
    number,
    date,
    note,
    allowOverCredit,
    lines: lines
      .filter((l) => l.productId)
      .map((l) => ({
        productId: l.productId,
        unit: l.unit,
        qty: Number(l.qty) || 0,
        freeQty: Number(l.freeQty) || 0,
        rate: Number(l.rate) || 0,
        discountPct: Number(l.discountPct) || 0,
        ...(isSale ? {} : { batchNo: l.batchNo, expiry: l.expiry || null, mrp: Number(l.mrp) || 0 }),
      })),
  });

  const cell = "px-2 py-2 align-top";
  const small = `${inputClass} px-2`;

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (suspicious.length === 0) return;
        const list = suspicious
          .map((l) => {
            const p = productMap.get(l.productId)!;
            return `• ${p.name}: ${l.qty} ${p.caseUnit} = ${(Number(l.qty) * p.packSize).toLocaleString("en-IN")} ${p.unit}`;
          })
          .join("\n");
        if (!window.confirm(`Please check these quantities:\n\n${list}\n\nAre these really cartons? Press OK to save, Cancel to fix.`))
          e.preventDefault();
      }}
      className="space-y-6"
    >
      <input type="hidden" name="payload" value={payload} />
      <ErrorNote error={state?.error} />

      <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={isSale ? "Customer" : "Supplier"} className="sm:col-span-2">
          <Combobox
            allowCreate={false}
            value={partyId}
            onChange={setPartyId}
            options={partyOptions}
            placeholder={isSale ? "Search customer…" : "Search supplier…"}
            onCreate={(text) => setAddingParty(text)}
            createLabel={(t) => (t ? `+ Add new ${isSale ? "customer" : "supplier"} “${t}”` : `+ Add new ${isSale ? "customer" : "supplier"}`)}
            required
          />
          {addingParty !== null && (
            <QuickPartyForm
              type={isSale ? "CUSTOMER" : "SUPPLIER"}
              initialName={addingParty}
              defaultState={businessState}
              onCancel={() => setAddingParty(null)}
              onCreated={(p) => {
                setPartyList((ls) => [...ls, p].sort((a, b) => a.name.localeCompare(b.name)));
                setPartyId(p.id);
                setAddingParty(null);
              }}
            />
          )}
          {party && (
            <span className="mt-1 block text-xs text-slate-500">
              {party.balance > 0
                ? `Already owes ${formatINR(party.balance)}`
                : party.balance < 0
                  ? `You owe ${formatINR(-party.balance)}`
                  : "No dues"}
              {party.creditLimit > 0 && ` · limit ${formatINR(party.creditLimit)}`}
              {interState && " · Inter-state (IGST)"}
            </span>
          )}
        </Field>
        {!isSale && (
          <Field label="Supplier bill no.">
            <Input value={number} onChange={(e) => setNumber(e.target.value)} required />
          </Field>
        )}
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-2 py-3 pl-4">Product</th>
              <th className="px-2 py-3">Unit</th>
              {!isSale && <th className="px-2 py-3">Batch</th>}
              {!isSale && <th className="px-2 py-3">Expiry</th>}
              {!isSale && <th className="px-2 py-3">MRP ₹ / pc</th>}
              <th className="px-2 py-3">Qty</th>
              <th className="px-2 py-3">Free</th>
              <th className="px-2 py-3">Rate ₹</th>
              <th className="px-2 py-3">Disc %</th>
              <th className="px-2 py-3">GST</th>
              <th className="px-2 py-3 text-right">Amount</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => {
              const p = productMap.get(l.productId);
              const c = p
                ? calcLine({
                    qty: Number(l.qty) || 0,
                    rate: toPaise(l.rate || 0),
                    discountPct: Number(l.discountPct) || 0,
                    gstRate: p.gstRate,
                  })
                : null;
              const f = factor(p, l.unit);
              const short = isSale && p && ((Number(l.qty) || 0) + (Number(l.freeQty) || 0)) * f > p.stock;
              return (
                <tr key={l.key}>
                  <td className={`${cell} pl-4`}>
                    <Combobox
                      className="min-w-64"
                      inputClassName={small}
                      allowCreate={false}
                      value={l.productId}
                      onChange={(id) => {
                        const np = productMap.get(id);
                        if (!np) return update(l.key, { productId: "", unit: "" });
                        // Companies bill in cartons; retailers usually buy loose.
                        const unit = !isSale && np.caseUnit ? np.caseUnit : np.unit;
                        update(l.key, {
                          productId: id,
                          unit,
                          rate: isSale ? String((np.salePrice * factor(np, unit)) / 100) : l.rate,
                        });
                      }}
                      options={productOptions}
                      placeholder="Search name or code…"
                    />
                    {short && (
                      <div className="mt-1 text-xs text-rose-600">
                        Only {p!.stock} {p!.unit} in stock
                        {p!.caseUnit && ` (${Math.floor(p!.stock / p!.packSize)} ${p!.caseUnit})`}
                      </div>
                    )}
                    {p && f > 1 && (
                      <div className="mt-1 text-xs text-slate-500">
                        1 {p.caseUnit} = {p.packSize} {p.unit}
                      </div>
                    )}
                  </td>
                  <td className={cell}>
                    {p && p.caseUnit ? (
                      <select
                        className={`${small} w-20`}
                        value={l.unit}
                        onChange={(e) => changeUnit(l, p, e.target.value)}
                      >
                        <option value={p.unit}>{p.unit}</option>
                        <option value={p.caseUnit}>{p.caseUnit}</option>
                      </select>
                    ) : (
                      <div className="pt-2 text-slate-500">{p?.unit}</div>
                    )}
                  </td>
                  {!isSale && (
                    <>
                      <td className={cell}>
                        <input className={`${small} w-24`} value={l.batchNo} onChange={(e) => update(l.key, { batchNo: e.target.value })} />
                      </td>
                      <td className={cell}>
                        <input type="date" className={`${small} w-36`} value={l.expiry} onChange={(e) => update(l.key, { expiry: e.target.value })} />
                      </td>
                      <td className={cell}>
                        <input type="number" step="0.01" min="0" className={`${small} w-20`} value={l.mrp} onChange={(e) => update(l.key, { mrp: e.target.value })} />
                      </td>
                    </>
                  )}
                  <td className={cell}>
                    <input
                      type="number"
                      min="0"
                      className={`${small} w-20 ${looksLikeLoose(l, p) ? "border-amber-400 ring-1 ring-amber-300" : ""}`}
                      value={l.qty}
                      onChange={(e) => update(l.key, { qty: e.target.value })}
                    />
                    {p && f > 1 && Number(l.qty) > 0 && (
                      <div className="mt-1 whitespace-nowrap text-xs font-medium text-slate-600">
                        = {((Number(l.qty) || 0) * f).toLocaleString("en-IN")} {p.unit}
                      </div>
                    )}
                    {p && looksLikeLoose(l, p) && (
                      <div className="mt-1 w-44 rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                        {l.qty} {p.caseUnit} is a lot. Did you mean {l.qty} {p.unit}?
                        <button
                          type="button"
                          onClick={() => changeUnit(l, p, p.unit)}
                          className="mt-1 block font-semibold text-amber-900 underline"
                        >
                          Change to {p.unit}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className={cell}>
                    <input type="number" min="0" className={`${small} w-16`} value={l.freeQty} onChange={(e) => update(l.key, { freeQty: e.target.value })} title="Scheme free goods" />
                  </td>
                  <td className={cell}>
                    <input type="number" step="0.01" min="0" className={`${small} w-24`} value={l.rate} onChange={(e) => update(l.key, { rate: e.target.value })} />
                  </td>
                  <td className={cell}>
                    <input type="number" step="0.01" min="0" max="100" className={`${small} w-16`} value={l.discountPct} onChange={(e) => update(l.key, { discountPct: e.target.value })} />
                  </td>
                  <td className={`${cell} pt-4 text-slate-500`}>{p ? `${p.gstRate}%` : ""}</td>
                  <td className={`${cell} pt-4 text-right tabular-nums font-medium`}>{c ? formatINR(c.amount) : ""}</td>
                  <td className={`${cell} pr-4 pt-3`}>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label="Remove line"
                      >
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="border-t border-slate-100 p-3">
          <Button type="button" variant="secondary" onClick={() => setLines((ls) => [...ls, blank()])}>
            + Add line
          </Button>
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Field label="Note">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </Field>
        <Card className="space-y-1 p-5 text-sm">
          <Row label="Taxable value" value={formatINR(totals.taxable)} />
          {interState ? (
            <Row label="IGST" value={formatINR(totals.igst)} />
          ) : (
            <>
              <Row label="CGST" value={formatINR(totals.cgst)} />
              <Row label="SGST" value={formatINR(totals.sgst)} />
            </>
          )}
          <Row label="Round off" value={formatINR(totals.roundOff)} />
          <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatINR(totals.total)}</span>
          </div>
        </Card>
      </div>

      {overLimit && (
        <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <input type="checkbox" checked={allowOverCredit} onChange={(e) => setAllowOverCredit(e.target.checked)} />
          This bill takes {party!.name} over their credit limit. Allow anyway?
        </label>
      )}

      <div className="flex justify-end">
        <Button disabled={pending} className="px-8">
          {pending ? "Saving…" : isSale ? "Save invoice" : "Save purchase"}
        </Button>
      </div>
    </form>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
