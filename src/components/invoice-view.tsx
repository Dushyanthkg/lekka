import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelInvoiceAction } from "@/app/actions/data";
import { CancelPanel } from "@/components/cancel-panel";
import { PrintButton } from "@/components/print-button";
import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { stateName } from "@/lib/gst";
import { amountInWords, formatDate, formatINR } from "@/lib/money";
import { requireSession } from "@/lib/session";

type Kind = "SALE" | "PURCHASE" | "SALE_RETURN";
const META: Record<Kind, { title: string; base: string; list: string; doc: string }> = {
  SALE: { title: "Tax Invoice", base: "sales", list: "sales", doc: "invoice" },
  PURCHASE: { title: "Purchase Bill", base: "purchases", list: "purchases", doc: "bill" },
  SALE_RETURN: { title: "Credit Note", base: "returns", list: "returns", doc: "credit note" },
};

export async function InvoiceView({ id, kind }: { id: string; kind: Kind }) {
  const s = await requireSession();
  const m = META[kind];
  const outward = kind !== "PURCHASE"; // we are the seller on sales and credit notes
  const [inv, biz] = await Promise.all([
    db.invoice.findFirst({
      where: { id, businessId: s.businessId, kind },
      include: {
        party: true,
        items: { include: { product: true }, orderBy: { id: "asc" } },
        cancelledBy: { select: { name: true } },
        returnOf: { select: { id: true, number: true, date: true } },
        returns: { select: { id: true, number: true, date: true, total: true, status: true }, orderBy: { createdAt: "asc" } },
      },
    }),
    db.business.findUniqueOrThrow({ where: { id: s.businessId } }),
  ]);
  if (!inv) notFound();
  const cancelled = inv.status === "CANCELLED";
  const canCancel = !cancelled && s.role !== "STAFF";
  const activeReturns = inv.returns.filter((r) => r.status === "ACTIVE");
  const canReturn = kind === "SALE" && !cancelled;

  const wa =
    outward && !cancelled && inv.party.phone
      ? `https://wa.me/91${inv.party.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(
          `Namaste ${inv.party.name}, ${m.doc} ${inv.number} dated ${formatDate(inv.date)} from ${biz.name}: ` +
            `${inv.items.length} items, total ${formatINR(inv.total)}.${kind === "SALE" ? " Thank you for your business!" : ""}`,
        )}`
      : null;

  const us = { name: biz.name, address: biz.address, gstin: biz.gstin, state: biz.stateCode, phone: biz.phone, email: biz.email };
  const them = { name: inv.party.name, address: inv.party.address, gstin: inv.party.gstin, state: inv.party.stateCode, phone: inv.party.phone, email: null };
  const seller = outward ? us : them;
  const buyer = outward ? them : us;

  // HSN-wise tax summary (required on B2B tax invoices).
  const summary = new Map<string, { hsn: string; rate: number; taxable: number; tax: number }>();
  for (const it of inv.items) {
    const k = `${it.product.hsn ?? ""}|${it.gstRate}`;
    const r = summary.get(k) ?? { hsn: it.product.hsn ?? "—", rate: it.gstRate, taxable: 0, tax: 0 };
    r.taxable += it.taxable;
    r.tax += it.tax;
    summary.set(k, r);
  }

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/${m.list}`} className="text-sm text-slate-500 hover:text-slate-800">
          ← All {m.list}
        </Link>
        <div className="flex flex-wrap gap-2">
          {canReturn && (
            <Link href={`/sales/${inv.id}/return`} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              ↺ Return goods
            </Link>
          )}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90">
              Share on WhatsApp
            </a>
          )}
          <PrintButton />
          {kind !== "SALE_RETURN" && (
            <Link href={`/${m.base}/new`} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
              + New {kind === "SALE" ? "invoice" : "purchase"}
            </Link>
          )}
        </div>
      </div>

      {cancelled && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="font-semibold">This {m.doc} is cancelled</div>
          <div>
            Reason: {inv.cancelReason} · by {inv.cancelledBy?.name ?? "—"} on {inv.cancelledAt && formatDate(inv.cancelledAt)}
          </div>
          <div className="mt-1 text-rose-700">
            Stock and the party&apos;s balance were reversed. The original stays here for your records.
            {kind === "PURCHASE" && " You can now enter the correct bill with the same bill number."}
          </div>
        </div>
      )}

      {activeReturns.length > 0 && (
        <div className="no-print mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Goods returned against this invoice:{" "}
          {activeReturns.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ", "}
              <Link href={`/returns/${r.id}`} className="font-medium underline">
                {r.number}
              </Link>{" "}
              ({formatINR(r.total)})
            </span>
          ))}
        </div>
      )}

      <Card className={`invoice-sheet relative p-6 text-sm sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none ${cancelled ? "opacity-70" : ""}`}>
        {cancelled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="-rotate-12 rounded-lg border-4 border-rose-500 px-6 py-2 text-4xl font-black tracking-widest text-rose-500/70">CANCELLED</span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap justify-between gap-6 border-b-2 border-slate-800 pb-4">
          <div className="min-w-0">
            {!outward && <div className="text-xs uppercase tracking-wide text-slate-500">Supplier</div>}
            <div className="text-2xl font-bold leading-tight">{seller.name}</div>
            <div className="mt-1 whitespace-pre-line text-slate-600">{seller.address}</div>
            <div className="text-slate-600">
              {seller.gstin && <span className="font-medium text-slate-800">GSTIN: {seller.gstin}</span>}
              {seller.state && <span> · {stateName(seller.state)} ({seller.state})</span>}
            </div>
            <div className="text-slate-600">{[seller.phone && `Ph: ${seller.phone}`, seller.email].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="text-lg font-bold uppercase tracking-widest text-slate-800">{m.title}</div>
            <table className="ml-auto mt-1 text-sm">
              <tbody>
                <Meta k={{ SALE: "Invoice no.", PURCHASE: "Bill no.", SALE_RETURN: "Credit note no." }[kind]} v={inv.number} bold />
                <Meta k="Date" v={formatDate(inv.date)} />
                {outward && (
                  // A shop with no state on file was billed as within our state, so that's the place of supply.
                  <Meta k="Place of supply" v={(() => { const st = buyer.state ?? (inv.interState ? null : us.state); return st ? `${stateName(st)} (${st})` : "—"; })()} />
                )}
                {inv.returnOf && <Meta k="Against invoice" v={`${inv.returnOf.number} · ${formatDate(inv.returnOf.date)}`} />}
              </tbody>
            </table>
          </div>
        </div>

        {/* Party */}
        <div className="grid gap-4 border-b border-slate-200 py-4 sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{outward ? "Bill to" : "Received by"}</div>
            <div className="font-semibold">{buyer.name}</div>
            <div className="whitespace-pre-line text-slate-600">{buyer.address}</div>
            <div className="text-slate-600">
              {buyer.gstin ? <span className="font-medium text-slate-800">GSTIN: {buyer.gstin}</span> : outward && "Unregistered"}
              {buyer.state && <span> · {stateName(buyer.state)} ({buyer.state})</span>}
            </div>
            {buyer.phone && <div className="text-slate-600">Ph: {buyer.phone}</div>}
          </div>
          {inv.note && (
            <div className="sm:text-right">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Note</div>
              <div className="text-slate-700">{inv.note}</div>
            </div>
          )}
        </div>

        {/* Items */}
        <div className="overflow-x-auto">
          <table className="mt-3 w-full">
            <thead className="border-y border-slate-300 bg-slate-50 text-left text-[11px] uppercase text-slate-600 print:bg-transparent">
              <tr>
                <th className="py-2 pl-1">#</th>
                <th className="py-2">Item</th>
                <th className="py-2">HSN</th>
                <th className="py-2">Batch</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-right">Disc</th>
                <th className="py-2 text-right">Taxable</th>
                <th className="py-2 text-right">GST</th>
                <th className="py-2 pr-1 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inv.items.map((it, i) => (
                <tr key={it.id} className="align-top">
                  <td className="py-2 pl-1">{i + 1}</td>
                  <td className="py-2 font-medium">
                    {it.product.name}
                    {it.product.code && <div className="font-mono text-[11px] font-normal text-slate-400">{it.product.code}</div>}
                  </td>
                  <td className="py-2 text-slate-600">{it.product.hsn}</td>
                  <td className="py-2 text-xs text-slate-500">{it.batchInfo}</td>
                  <td className="py-2 text-right tabular-nums whitespace-nowrap">
                    {it.qty} {it.unit}
                    {it.freeQty > 0 && <span className="text-xs text-emerald-700"> +{it.freeQty} free</span>}
                    {it.unitFactor > 1 && <div className="text-[11px] text-slate-400">= {(it.qty + it.freeQty) * it.unitFactor} {it.product.unit}</div>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatINR(it.rate)}</td>
                  <td className="py-2 text-right tabular-nums">{it.discountPct ? `${it.discountPct}%` : ""}</td>
                  <td className="py-2 text-right tabular-nums">{formatINR(it.taxable)}</td>
                  <td className="py-2 text-right">{it.gstRate}%</td>
                  <td className="py-2 pr-1 text-right tabular-nums">{formatINR(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Tax summary + totals */}
        <div className="mt-4 grid gap-6 border-t border-slate-300 pt-4 md:grid-cols-[1fr_18rem] print:grid-cols-[1fr_16rem]">
          <div>
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1">HSN</th>
                  <th className="py-1 text-right">Taxable</th>
                  {inv.interState ? (
                    <th className="py-1 text-right">IGST</th>
                  ) : (
                    <>
                      <th className="py-1 text-right">CGST</th>
                      <th className="py-1 text-right">SGST</th>
                    </>
                  )}
                  <th className="py-1 text-right">Total tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...summary.values()].map((r) => {
                  const half = Math.floor(r.tax / 2);
                  return (
                    <tr key={`${r.hsn}-${r.rate}`}>
                      <td className="py-1">{r.hsn}</td>
                      <td className="py-1 text-right tabular-nums">{formatINR(r.taxable)}</td>
                      {inv.interState ? (
                        <td className="py-1 text-right tabular-nums">
                          {r.rate}% · {formatINR(r.tax)}
                        </td>
                      ) : (
                        <>
                          <td className="py-1 text-right tabular-nums">
                            {r.rate / 2}% · {formatINR(half)}
                          </td>
                          <td className="py-1 text-right tabular-nums">
                            {r.rate / 2}% · {formatINR(r.tax - half)}
                          </td>
                        </>
                      )}
                      <td className="py-1 text-right tabular-nums">{formatINR(r.tax)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-sm">
              <span className="text-slate-500">Amount in words: </span>
              <span className="font-medium">{amountInWords(inv.total)}</span>
            </p>
          </div>
          <div className="space-y-1">
            <Line label="Taxable value" v={inv.taxable} />
            {inv.interState ? (
              <Line label="IGST" v={inv.igst} />
            ) : (
              <>
                <Line label="CGST" v={inv.cgst} />
                <Line label="SGST" v={inv.sgst} />
              </>
            )}
            <Line label="Round off" v={inv.roundOff} />
            <div className="flex justify-between border-t-2 border-slate-800 pt-2 text-lg font-bold">
              <span>{kind === "SALE_RETURN" ? "Credit" : "Total"}</span>
              <span className="tabular-nums">{formatINR(inv.total)}</span>
            </div>
          </div>
        </div>

        {/* Footer: payment details, terms, signature (only on documents we issue) */}
        {outward && (
          <div className="mt-6 grid gap-6 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
            <div className="space-y-3 text-xs text-slate-600">
              {kind === "SALE" && (biz.bankAccount || biz.upiId) && (
                <div>
                  <div className="font-semibold uppercase tracking-wide text-slate-500">Payment details</div>
                  {biz.bankAccount && (
                    <div>
                      {biz.bankName && `${biz.bankName} · `}A/c {biz.bankAccount}
                      {biz.bankIfsc && ` · IFSC ${biz.bankIfsc}`}
                    </div>
                  )}
                  {biz.upiId && <div>UPI: {biz.upiId}</div>}
                </div>
              )}
              {kind === "SALE" && biz.invoiceTerms && (
                <div>
                  <div className="font-semibold uppercase tracking-wide text-slate-500">Terms</div>
                  <div className="whitespace-pre-line">{biz.invoiceTerms}</div>
                </div>
              )}
              <div className="text-[11px] text-slate-400">This is a computer-generated {m.doc}.</div>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold">For {biz.name}</div>
              <div className="mt-12 border-t border-slate-400 pt-1 text-slate-500">Authorised signatory</div>
            </div>
          </div>
        )}
      </Card>

      {canCancel && (
        <div className="no-print mt-6">
          <CancelPanel
            action={cancelInvoiceAction.bind(null, inv.id)}
            label={`Cancel this ${m.doc}`}
            explain={
              kind === "SALE"
                ? `Stock goes back to the godown and ${formatINR(inv.total)} is removed from ${inv.party.name}'s dues. The invoice stays in your records marked "Cancelled".`
                : kind === "SALE_RETURN"
                  ? `${formatINR(inv.total)} is added back to ${inv.party.name}'s dues and the returned goods are taken out of stock again.`
                  : `Stock from this bill is removed and ${formatINR(inv.total)} is taken off what you owe ${inv.party.name}. Then you can enter the correct bill.`
            }
          />
        </div>
      )}
    </>
  );
}

function Meta({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <tr>
      <td className="pr-3 text-right text-slate-500">{k}</td>
      <td className={`text-right ${bold ? "font-semibold" : ""}`}>{v}</td>
    </tr>
  );
}

function Line({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="tabular-nums">{formatINR(v)}</span>
    </div>
  );
}
