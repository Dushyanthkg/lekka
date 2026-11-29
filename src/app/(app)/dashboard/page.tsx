import Link from "next/link";
import { Card, LinkButton, PageHeader, Stat } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate, formatINR, formatINRShort } from "@/lib/money";
import { daysFromNow, partyBalances, stockByProduct, stockValue } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function Dashboard() {
  const s = await requireSession();
  const b = s.businessId;
  const today = daysFromNow(0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  const [todaySales, monthSales, monthPurchases, received, balances, stock, products, expiring, recent, parties, value, profitRow, monthReturns, returnedCostRow] =
    await Promise.all([
      db.invoice.aggregate({ where: { businessId: b, kind: "SALE", status: "ACTIVE", date: { gte: today } }, _sum: { total: true }, _count: true }),
      db.invoice.aggregate({ where: { businessId: b, kind: "SALE", status: "ACTIVE", date: { gte: monthStart } }, _sum: { total: true, taxable: true } }),
      db.invoice.aggregate({ where: { businessId: b, kind: "PURCHASE", status: "ACTIVE", date: { gte: monthStart } }, _sum: { total: true } }),
      db.payment.aggregate({ where: { businessId: b, direction: "IN", status: "ACTIVE", date: { gte: monthStart } }, _sum: { amount: true } }),
      partyBalances(b),
      stockByProduct(b),
      db.product.findMany({ where: { businessId: b, active: true }, select: { id: true, name: true, reorderLevel: true } }),
      db.batch.count({ where: { businessId: b, qtyOnHand: { gt: 0 }, expiry: { lte: daysFromNow(60) } } }),
      db.invoice.findMany({ where: { businessId: b, kind: "SALE", status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 6, include: { party: { select: { name: true } } } }),
      db.party.findMany({ where: { businessId: b }, select: { id: true, name: true, phone: true } }),
      stockValue(b),
      // Gross margin this month = sales taxable value − cost of goods that left stock.
      db.$queryRaw<{ cogs: bigint | null }[]>`
        SELECT SUM(-m.qty * bt."purchasePrice")::bigint AS cogs
        FROM "StockMovement" m JOIN "Batch" bt ON bt.id = m."batchId"
        JOIN "Invoice" i ON i.id = m."invoiceId"
        WHERE m."businessId" = ${b} AND m.type = 'SALE' AND i.status = 'ACTIVE' AND i.date >= ${monthStart}`,
      db.invoice.aggregate({ where: { businessId: b, kind: "SALE_RETURN", status: "ACTIVE", date: { gte: monthStart } }, _sum: { total: true, taxable: true } }),
      // Cost of goods that came back in resellable condition (net of write-offs).
      db.$queryRaw<{ cost: bigint | null }[]>`
        SELECT SUM(m.qty * bt."purchasePrice")::bigint AS cost
        FROM "StockMovement" m JOIN "Batch" bt ON bt.id = m."batchId"
        JOIN "Invoice" i ON i.id = m."invoiceId"
        WHERE m."businessId" = ${b} AND i.kind = 'SALE_RETURN' AND i.status = 'ACTIVE' AND i.date >= ${monthStart}`,
    ]);

  let receivable = 0;
  let payable = 0;
  for (const v of balances.values()) {
    if (v > 0) receivable += v;
    else payable -= v;
  }
  const low = products.filter((p) => (stock.get(p.id) ?? 0) <= p.reorderLevel);
  // Returns: their value comes off sales; resellable goods' cost comes off COGS.
  const cogs = Number(profitRow[0]?.cogs ?? 0) - Number(returnedCostRow[0]?.cost ?? 0);
  const netMonthSales = (monthSales._sum.total ?? 0) - (monthReturns._sum.total ?? 0);
  const margin = (monthSales._sum.taxable ?? 0) - (monthReturns._sum.taxable ?? 0) - cogs;

  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const topDues = [...balances.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, v]) => ({ ...partyMap.get(id)!, balance: v }));

  return (
    <>
      <PageHeader
        title={`Namaste, ${s.name.split(" ")[0]}`}
        subtitle={today.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        action={
          <div className="flex gap-2">
            <LinkButton href="/purchases/new" variant="secondary">+ Purchase</LinkButton>
            <LinkButton href="/sales/new">+ Sale</LinkButton>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Today's sales" value={formatINRShort(todaySales._sum.total ?? 0)} hint={`${todaySales._count} invoice(s)`} />
        <Stat
          label="Sales this month"
          value={formatINRShort(netMonthSales)}
          hint={`${monthReturns._sum.total ? `After returns ${formatINRShort(monthReturns._sum.total)} · ` : ""}Purchases ${formatINRShort(monthPurchases._sum.total ?? 0)}`}
        />
        <Stat label="Gross margin (month)" value={formatINRShort(margin)} tone={margin >= 0 ? "good" : "bad"} hint="Sales value − cost of goods sold" />
        <Stat label="Collected this month" value={formatINRShort(received._sum.amount ?? 0)} href="/payments" />
        <Stat label="Customers owe you" value={formatINRShort(receivable)} tone="good" href="/parties?show=receivable" />
        <Stat label="You owe suppliers" value={formatINRShort(payable)} tone="bad" href="/parties?show=payable" />
        <Stat label="Stock value" value={formatINRShort(value)} href="/reports/stock" />
        <Stat
          label="Alerts"
          value={`${low.length} low · ${expiring} expiring`}
          tone={low.length || expiring ? "warn" : "default"}
          hint="Low stock / expiry ≤ 60 days"
          href="/reports/stock"
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Biggest dues to collect</h2>
            <Link href="/parties?show=receivable" className="text-sm text-emerald-700 hover:underline">All</Link>
          </div>
          {topDues.length === 0 && <p className="text-sm text-slate-500">Nobody owes you money. 🎉</p>}
          <ul className="divide-y divide-slate-100">
            {topDues.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                <Link href={`/parties/${p.id}`} className="hover:underline">{p.name}</Link>
                <span className="font-medium tabular-nums text-emerald-700">{formatINR(p.balance)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recent invoices</h2>
            <Link href="/sales" className="text-sm text-emerald-700 hover:underline">All</Link>
          </div>
          {recent.length === 0 && <p className="text-sm text-slate-500">No sales yet.</p>}
          <ul className="divide-y divide-slate-100">
            {recent.map((i) => (
              <li key={i.id} className="flex items-center justify-between py-2 text-sm">
                <Link href={`/sales/${i.id}`} className="hover:underline">
                  <span className="font-medium">{i.number}</span> · {i.party.name}
                  <span className="text-slate-400"> · {formatDate(i.date)}</span>
                </Link>
                <span className="tabular-nums">{formatINR(i.total)}</span>
              </li>
            ))}
          </ul>
        </Card>
        {low.length > 0 && (
          <Card className="p-5 lg:col-span-2">
            <h2 className="mb-3 font-semibold">Reorder soon</h2>
            <div className="flex flex-wrap gap-2">
              {low.map((p) => (
                <span key={p.id} className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-800">
                  {p.name} · {stock.get(p.id) ?? 0} left
                </span>
              ))}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
