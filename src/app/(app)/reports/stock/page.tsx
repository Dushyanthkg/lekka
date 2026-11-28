import Link from "next/link";
import { Badge, Empty, PageHeader, Stat, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { reasonLabel } from "@/lib/labels";
import { formatDate, formatINR } from "@/lib/money";
import { daysFromNow, stockValue } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function StockReportPage({ searchParams }: PageProps<"/reports/stock">) {
  const s = await requireSession();
  const { adjusted, all } = await searchParams;
  const canAdjust = s.role !== "STAFF";
  const [batches, value, adjustments] = await Promise.all([
    db.batch.findMany({
      where: { businessId: s.businessId, ...(all ? {} : { qtyOnHand: { gt: 0 } }) },
      include: { product: { select: { name: true, unit: true } } },
      orderBy: [{ expiry: { sort: "asc", nulls: "last" } }],
    }),
    stockValue(s.businessId),
    db.stockMovement.findMany({
      where: { businessId: s.businessId, type: "ADJUSTMENT" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        product: { select: { name: true, unit: true } },
        batch: { select: { batchNo: true, purchasePrice: true } },
        createdBy: { select: { name: true } },
      },
    }),
  ]);
  const today = daysFromNow(0);
  const soon = daysFromNow(60);
  const live = batches.filter((b) => b.qtyOnHand > 0);
  const expired = live.filter((b) => b.expiry && b.expiry < today);
  const expiring = live.filter((b) => b.expiry && b.expiry >= today && b.expiry <= soon);
  const atRisk = [...expired, ...expiring].reduce((a, b) => a + b.qtyOnHand * b.purchasePrice, 0);
  const lossThisMonth = adjustments
    .filter((a) => a.qty < 0 && a.createdAt >= new Date(today.getFullYear(), today.getMonth(), 1))
    .reduce((t, a) => t - a.qty * a.batch.purchasePrice, 0);

  return (
    <>
      <PageHeader title="Stock & expiry" subtitle="Every batch in your godown, soonest expiry first" />
      {adjusted && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Stock adjusted ✓</div>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Stock value (at cost)" value={formatINR(value)} />
        <Stat label="Batches expiring ≤ 60 days" value={String(expiring.length)} tone="warn" />
        <Stat label="Value at risk" value={formatINR(atRisk)} hint={`${expired.length} batch(es) already expired`} tone="bad" />
        <Stat label="Stock lost this month" value={formatINR(lossThisMonth)} hint="Damaged, expired, missing" tone={lossThisMonth ? "bad" : "default"} />
      </div>

      <div className="mb-3 flex justify-end">
        <Link href={all ? "/reports/stock" : "/reports/stock?all=1"} className="text-sm text-emerald-700 hover:underline">
          {all ? "Hide empty batches" : "Show empty batches too"}
        </Link>
      </div>
      <Table head={["Product", "Batch", "Expiry", "MRP", "Cost", "Qty", "Value", ""]}>
        {batches.length === 0 && <Empty>No stock yet. Record a purchase to add stock.</Empty>}
        {batches.map((b) => {
          const isExpired = b.expiry && b.expiry < today;
          const isSoon = b.expiry && !isExpired && b.expiry <= soon;
          return (
            <tr key={b.id} className={isExpired && b.qtyOnHand > 0 ? "bg-rose-50/50" : b.qtyOnHand === 0 ? "text-slate-400" : ""}>
              <td className="px-4 py-3 font-medium">{b.product.name}</td>
              <td className="px-4 py-3 text-slate-600">{b.batchNo}</td>
              <td className="px-4 py-3 whitespace-nowrap">
                {b.expiry ? formatDate(b.expiry) : "—"}{" "}
                {isExpired && b.qtyOnHand > 0 && <Badge tone="bad">Expired</Badge>}
                {isSoon && b.qtyOnHand > 0 && <Badge tone="warn">Soon</Badge>}
              </td>
              <td className="px-4 py-3 tabular-nums">{formatINR(b.mrp)}</td>
              <td className="px-4 py-3 tabular-nums">{formatINR(b.purchasePrice)}</td>
              <td className="px-4 py-3 tabular-nums">{b.qtyOnHand} {b.product.unit}</td>
              <td className="px-4 py-3 tabular-nums">{formatINR(b.qtyOnHand * b.purchasePrice)}</td>
              <td className="px-4 py-3 text-right">
                {canAdjust && (
                  <Link href={`/reports/stock/adjust/${b.id}`} className="text-xs font-medium text-emerald-700 hover:underline">
                    Adjust
                  </Link>
                )}
              </td>
            </tr>
          );
        })}
      </Table>

      <h2 className="mb-3 mt-10 font-semibold">Adjustment history</h2>
      <Table head={["When", "Product", "Batch", "Change", "Reason", "Note", "By", "Value"]}>
        {adjustments.length === 0 && <Empty>No adjustments yet.</Empty>}
        {adjustments.map((a) => (
          <tr key={a.id}>
            <td className="px-4 py-3 whitespace-nowrap">{formatDate(a.createdAt)}</td>
            <td className="px-4 py-3">{a.product.name}</td>
            <td className="px-4 py-3 text-slate-600">{a.batch.batchNo}</td>
            <td className={`px-4 py-3 tabular-nums font-medium ${a.qty < 0 ? "text-rose-700" : "text-emerald-700"}`}>
              {a.qty > 0 ? "+" : ""}
              {a.qty} {a.product.unit}
            </td>
            <td className="px-4 py-3">{reasonLabel(a.reason)}</td>
            <td className="px-4 py-3 text-slate-500">{a.note}</td>
            <td className="px-4 py-3">{a.createdBy?.name ?? "—"}</td>
            <td className="px-4 py-3 tabular-nums">{formatINR(Math.abs(a.qty) * a.batch.purchasePrice)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
