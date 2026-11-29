import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentForm } from "@/components/forms";
import { Card, PageHeader, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { stateName } from "@/lib/gst";
import { formatDate, formatINR } from "@/lib/money";
import { todayISO } from "@/lib/queries";
import { requireSession } from "@/lib/session";

export default async function PartyPage({ params }: PageProps<"/parties/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  const [party, business] = await Promise.all([
    db.party.findFirst({
      where: { id, businessId: s.businessId },
      include: { ledger: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] } },
    }),
    db.business.findUniqueOrThrow({ where: { id: s.businessId } }),
  ]);
  if (!party) notFound();

  const rows = runningBalances(party.ledger);
  const balance = rows.at(-1)?.running ?? 0;

  const waText =
    balance > 0
      ? `Namaste ${party.name}, this is a gentle reminder from ${business.name}. ` +
        `Your outstanding balance is ${formatINR(balance)}. Kindly arrange the payment. Thank you!`
      : "";
  const waLink =
    party.phone && balance > 0
      ? `https://wa.me/91${party.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(waText)}`
      : null;

  return (
    <>
      <PageHeader
        title={party.name}
        subtitle={[party.type.toLowerCase(), party.phone, party.gstin, stateName(party.stateCode)]
          .filter(Boolean)
          .join(" · ")}
        action={
          waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              Send WhatsApp reminder
            </a>
          )
        }
      />
      <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">Current balance</div>
          <div
            className={`mt-1 text-3xl font-semibold tabular-nums ${
              balance > 0 ? "text-emerald-700" : balance < 0 ? "text-rose-700" : "text-slate-500"
            }`}
          >
            {formatINR(Math.abs(balance))}
          </div>
          <div className="text-sm text-slate-500">
            {balance > 0 ? "They owe you" : balance < 0 ? "You owe them" : "All settled"}
          </div>
        </div>
        {party.creditLimit > 0 && (
          <div className="text-right text-sm text-slate-500">
            Credit limit {formatINR(party.creditLimit)}
            <br />
            {balance > party.creditLimit ? (
              <span className="font-medium text-rose-700">Over limit</span>
            ) : (
              <>Available {formatINR(party.creditLimit - Math.max(balance, 0))}</>
            )}
          </div>
        )}
      </Card>

      <PaymentForm
        parties={[party]}
        today={todayISO()}
        defaultPartyId={party.id}
        defaultDirection={party.type === "SUPPLIER" ? "OUT" : "IN"}
      />

      <h2 className="mb-3 font-semibold">Ledger statement</h2>
      <Table head={["Date", "Particulars", "Debit (they owe)", "Credit (paid / we owe)", "Balance"]}>
        {rows.length === 0 && (
          <tr>
            <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No transactions yet.</td>
          </tr>
        )}
        {rows.map((e) => (
          <tr key={e.id}>
            <td className="px-4 py-3 whitespace-nowrap">{formatDate(e.date)}</td>
            <td className="px-4 py-3">
              {e.refId && (e.type === "SALE" || e.type === "PURCHASE" || e.type === "SALE_RETURN") ? (
                <Link
                  href={`/${e.type === "SALE" ? "sales" : e.type === "SALE_RETURN" ? "returns" : "purchases"}/${e.refId}`}
                  className="text-emerald-700 hover:underline"
                >
                  {e.narration}
                </Link>
              ) : (
                <span className={e.type === "CANCELLATION" ? "text-rose-700" : ""}>{e.narration}</span>
              )}
            </td>
            <td className="px-4 py-3 tabular-nums">{e.debit ? formatINR(e.debit) : ""}</td>
            <td className="px-4 py-3 tabular-nums">{e.credit ? formatINR(e.credit) : ""}</td>
            <td className="px-4 py-3 tabular-nums font-medium">
              {formatINR(Math.abs(e.running))} {e.running > 0 ? "Dr" : e.running < 0 ? "Cr" : ""}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function runningBalances<T extends { debit: number; credit: number }>(entries: T[]) {
  const out: (T & { running: number })[] = [];
  for (const e of entries) out.push({ ...e, running: (out.at(-1)?.running ?? 0) + e.debit - e.credit });
  return out;
}
