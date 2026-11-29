import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelInvoiceAction } from "@/app/actions/data";
import { CancelPanel } from "@/components/cancel-panel";
import { PrintButton } from "@/components/print-button";
import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { stateName } from "@/lib/gst";
import { formatDate, formatINR } from "@/lib/money";
import { requireSession } from "@/lib/session";

export async function InvoiceView({ id, kind }: { id: string; kind: "SALE" | "PURCHASE" }) {
  const s = await requireSession();
  const isSale = kind === "SALE";
  const [inv, biz] = await Promise.all([
    db.invoice.findFirst({
      where: { id, businessId: s.businessId, kind },
      include: {
        party: true,
        items: { include: { product: true } },
        cancelledBy: { select: { name: true } },
      },
    }),
    db.business.findUniqueOrThrow({ where: { id: s.businessId } }),
  ]);
  if (!inv) notFound();
  const cancelled = inv.status === "CANCELLED";
  const canCancel = !cancelled && s.role !== "STAFF";

  const wa =
    isSale && !cancelled && inv.party.phone
      ? `https://wa.me/91${inv.party.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(
          `Namaste ${inv.party.name}, invoice ${inv.number} dated ${formatDate(inv.date)} from ${biz.name}: ` +
            `${inv.items.length} items, total ${formatINR(inv.total)}. Thank you for your business!`,
        )}`
      : null;

  // From / To depends on direction.
  const seller = isSale ? { name: biz.name, address: biz.address, gstin: biz.gstin, state: biz.stateCode, phone: null } : { name: inv.party.name, address: inv.party.address, gstin: inv.party.gstin, state: inv.party.stateCode, phone: inv.party.phone };
  const buyer = isSale ? { name: inv.party.name, address: inv.party.address, gstin: inv.party.gstin, phone: inv.party.phone } : { name: biz.name, address: biz.address, gstin: biz.gstin, phone: null };

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={isSale ? "/sales" : "/purchases"} className="text-sm text-slate-500 hover:text-slate-800">
          ← All {isSale ? "sales" : "purchases"}
        </Link>
        <div className="flex flex-wrap gap-2">
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90">
              Share on WhatsApp
            </a>
          )}
          <PrintButton />
          <Link
            href={isSale ? "/sales/new" : "/purchases/new"}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            + New {isSale ? "invoice" : "purchase"}
          </Link>
        </div>
      </div>

      {cancelled && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="font-semibold">This {isSale ? "invoice" : "bill"} is cancelled</div>
          <div>
            Reason: {inv.cancelReason} · by {inv.cancelledBy?.name ?? "—"} on{" "}
            {inv.cancelledAt && formatDate(inv.cancelledAt)}
          </div>
          <div className="mt-1 text-rose-700">
            Stock and the party&apos;s balance were reversed. The original stays here for your records.
            {!isSale && " You can now enter the correct bill with the same bill number."}
          </div>
        </div>
      )}

      <Card className={`relative p-6 sm:p-8 print:border-0 print:shadow-none ${cancelled ? "opacity-70" : ""}`}>
        {cancelled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="-rotate-12 rounded-lg border-4 border-rose-500 px-6 py-2 text-4xl font-black tracking-widest text-rose-500/70">
              CANCELLED
            </span>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-6 border-b border-slate-200 pb-6">
          <div>
            {!isSale && <div className="text-xs uppercase tracking-wide text-slate-500">Supplier</div>}
            <div className="text-xl font-bold">{seller.name}</div>
            <div className="text-sm text-slate-600">
              {seller.address}
              {seller.gstin && <div>GSTIN: {seller.gstin}</div>}
              {seller.state && <div>State: {stateName(seller.state)} ({seller.state})</div>}
              {seller.phone && <div>Ph: {seller.phone}</div>}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              {isSale ? "Tax Invoice" : "Purchase Bill"}
            </div>
            <div className="text-lg font-semibold">{inv.number}</div>
            <div className="text-sm text-slate-600">{formatDate(inv.date)}</div>
          </div>
        </div>

        <div className="border-b border-slate-200 py-4 text-sm">
          <div className="text-xs uppercase tracking-wide text-slate-500">{isSale ? "Bill to" : "Received by"}</div>
          <div className="font-semibold">{buyer.name}</div>
          <div className="text-slate-600">
            {buyer.address}
            {buyer.gstin && <div>GSTIN: {buyer.gstin}</div>}
            {buyer.phone && <div>Ph: {buyer.phone}</div>}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="mt-4 w-full text-sm">
            <thead className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">#</th>
                <th className="py-2">Item</th>
                <th className="py-2">HSN</th>
                <th className="py-2">Batch</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-right">Disc</th>
                <th className="py-2 text-right">GST</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inv.items.map((it, i) => (
                <tr key={it.id}>
                  <td className="py-2">{i + 1}</td>
                  <td className="py-2 font-medium">{it.product.name}</td>
                  <td className="py-2 text-slate-600">{it.product.hsn}</td>
                  <td className="py-2 text-xs text-slate-500">{it.batchInfo}</td>
                  <td className="py-2 text-right tabular-nums whitespace-nowrap">
                    {it.qty} {it.unit}
                    {it.freeQty > 0 && <span className="text-xs text-emerald-700"> +{it.freeQty} free</span>}
                    {it.unitFactor > 1 && <div className="text-[11px] text-slate-400">= {(it.qty + it.freeQty) * it.unitFactor} {it.product.unit}</div>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatINR(it.rate)}</td>
                  <td className="py-2 text-right tabular-nums">{it.discountPct ? `${it.discountPct}%` : ""}</td>
                  <td className="py-2 text-right">{it.gstRate}%</td>
                  <td className="py-2 text-right tabular-nums">{formatINR(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex justify-end">
          <div className="w-full max-w-xs space-y-1 text-sm">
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
            <div className="flex justify-between border-t border-slate-300 pt-2 text-lg font-bold">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(inv.total)}</span>
            </div>
          </div>
        </div>
        {inv.note && <p className="mt-6 text-sm text-slate-600">Note: {inv.note}</p>}
      </Card>

      {canCancel && (
        <div className="no-print mt-6">
          <CancelPanel
            action={cancelInvoiceAction.bind(null, inv.id)}
            label={isSale ? "Cancel this invoice" : "Cancel this purchase bill"}
            explain={
              isSale
                ? `Stock goes back to the godown and ${formatINR(inv.total)} is removed from ${inv.party.name}'s dues. The invoice stays in your records marked "Cancelled".`
                : `Stock from this bill is removed and ${formatINR(inv.total)} is taken off what you owe ${inv.party.name}. Then you can enter the correct bill.`
            }
          />
        </div>
      )}
    </>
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
