import Link from "next/link";
import { PartyForm } from "@/components/forms";
import { Badge, Empty, PageHeader, Stat, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { partyBalances } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function PartiesPage({ searchParams }: PageProps<"/parties">) {
  const s = await requireSession();
  const { show } = await searchParams;
  const [parties, balances] = await Promise.all([
    db.party.findMany({ where: { businessId: s.businessId }, orderBy: { name: "asc" } }),
    partyBalances(s.businessId),
  ]);

  let receivable = 0;
  let payable = 0;
  for (const b of balances.values()) {
    if (b > 0) receivable += b;
    else payable -= b;
  }

  const rows = parties
    .map((p) => ({ ...p, balance: balances.get(p.id) ?? 0 }))
    .filter((p) =>
      show === "receivable" ? p.balance > 0 : show === "payable" ? p.balance < 0 : true,
    )
    .sort((a, b) => (show ? Math.abs(b.balance) - Math.abs(a.balance) : 0));

  const tab = (key: string | undefined, label: string) => (
    <Link
      href={key ? `/parties?show=${key}` : "/parties"}
      className={`rounded-lg px-3 py-1.5 text-sm ${
        show === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-200"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title="Parties & dues" subtitle="Retailers, suppliers and who owes whom" />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Stat label="Customers owe you" value={formatINR(receivable)} tone="good" href="/parties?show=receivable" />
        <Stat label="You owe suppliers" value={formatINR(payable)} tone="bad" href="/parties?show=payable" />
      </div>
      <PartyForm />
      <div className="mb-3 flex gap-2">
        {tab(undefined, "All")}
        {tab("receivable", "They owe me")}
        {tab("payable", "I owe them")}
      </div>
      <Table head={["Party", "Type", "Phone", "Credit limit", "Balance"]}>
        {rows.length === 0 && <Empty>No parties here yet.</Empty>}
        {rows.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50">
            <td className="px-4 py-3">
              <Link href={`/parties/${p.id}`} className="font-medium text-emerald-700 hover:underline">
                {p.name}
              </Link>
              {p.gstin && <div className="text-xs text-slate-500">{p.gstin}</div>}
            </td>
            <td className="px-4 py-3">
              <Badge>{p.type.toLowerCase()}</Badge>
            </td>
            <td className="px-4 py-3 text-slate-600">{p.phone}</td>
            <td className="px-4 py-3 tabular-nums text-slate-600">
              {p.creditLimit ? formatINR(p.creditLimit) : "—"}
            </td>
            <td className="px-4 py-3 tabular-nums">
              <BalanceCell balance={p.balance} />
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function BalanceCell({ balance }: { balance: number }) {
  if (balance === 0) return <span className="text-slate-400">Settled</span>;
  return balance > 0 ? (
    <span className="font-medium text-emerald-700">{formatINR(balance)} <span className="text-xs font-normal">they owe</span></span>
  ) : (
    <span className="font-medium text-rose-700">{formatINR(-balance)} <span className="text-xs font-normal">I owe</span></span>
  );
}
