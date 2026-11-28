import Link from "next/link";
import { cancelPaymentAction } from "@/app/actions/data";
import { CancelPanel } from "@/components/cancel-panel";
import { PaymentForm } from "@/components/forms";
import { Badge, Empty, PageHeader, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate, formatINR } from "@/lib/money";
import { todayISO } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function PaymentsPage() {
  const s = await requireSession();
  const [parties, payments] = await Promise.all([
    db.party.findMany({ where: { businessId: s.businessId }, orderBy: { name: "asc" }, select: { id: true, name: true, type: true } }),
    db.payment.findMany({
      where: { businessId: s.businessId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: { party: { select: { name: true } }, cancelledBy: { select: { name: true } } },
    }),
  ]);

  return (
    <>
      <PageHeader title="Payments" subtitle="Money received from retailers and paid to suppliers" />
      <PaymentForm parties={parties} today={todayISO()} />
      <Table head={["Date", "Party", "Type", "Mode", "Reference", "Amount", ""]}>
        {payments.length === 0 && <Empty>No payments recorded yet.</Empty>}
        {payments.map((p) => (
          <tr key={p.id} className={p.status === "CANCELLED" ? "text-slate-400" : "hover:bg-slate-50"}>
            <td className="px-4 py-3 whitespace-nowrap">{formatDate(p.date)}</td>
            <td className="px-4 py-3">
              <Link href={`/parties/${p.partyId}`} className="text-emerald-700 hover:underline">
                {p.party.name}
              </Link>
            </td>
            <td className="px-4 py-3">
              {p.direction === "IN" ? <Badge tone="good">Received</Badge> : <Badge tone="bad">Paid</Badge>}
            </td>
            <td className="px-4 py-3">{p.mode}</td>
            <td className="px-4 py-3 text-slate-500">{p.reference}</td>
            <td className={`px-4 py-3 tabular-nums font-medium ${p.status === "CANCELLED" ? "line-through" : ""}`}>
              {formatINR(p.amount)}
            </td>
            <td className="px-4 py-3 text-right">
              {p.status === "CANCELLED" ? (
                <span className="text-xs">
                  <Badge tone="bad">Cancelled</Badge>
                  <span className="mt-1 block">
                    {p.cancelReason} · {p.cancelledBy?.name}
                  </span>
                </span>
              ) : (
                s.role !== "STAFF" && (
                  <CancelPanel
                    compact
                    action={cancelPaymentAction.bind(null, p.id)}
                    label="Cancel"
                    explain={`${formatINR(p.amount)} will be reversed in ${p.party.name}'s balance. The entry stays visible as cancelled.`}
                  />
                )
              )}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
