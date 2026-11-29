import Link from "next/link";
import { db } from "@/lib/db";
import { formatDate, formatINR } from "@/lib/money";
import { Badge, Empty, Table } from "./ui";

const BASE = { SALE: "sales", PURCHASE: "purchases", SALE_RETURN: "returns" } as const;

export async function InvoiceList({ businessId, kind }: { businessId: string; kind: "SALE" | "PURCHASE" | "SALE_RETURN" }) {
  const invoices = await db.invoice.findMany({
    where: { businessId, kind },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 200,
    include: { party: { select: { name: true } }, returnOf: { select: { id: true, number: true } }, _count: { select: { items: true } } },
  });
  return (
    <Table head={["Date", kind === "SALE" ? "Invoice" : kind === "SALE_RETURN" ? "Credit note" : "Bill no.", "Party", "Items", "Tax", "Total"]}>
      {invoices.length === 0 && <Empty>Nothing here yet.</Empty>}
      {invoices.map((i) => (
        <tr key={i.id} className={i.status === "CANCELLED" ? "text-slate-400" : "hover:bg-slate-50"}>
          <td className="px-4 py-3 whitespace-nowrap">{formatDate(i.date)}</td>
          <td className="px-4 py-3">
            <Link
              href={`/${BASE[kind]}/${i.id}`}
              className={`font-medium hover:underline ${i.status === "CANCELLED" ? "line-through" : "text-emerald-700"}`}
            >
              {i.number}
            </Link>
            {i.status === "CANCELLED" && <span className="ml-2"><Badge tone="bad">Cancelled</Badge></span>}
            {i.returnOf && (
              <div className="text-xs text-slate-500">
                against{" "}
                <Link href={`/sales/${i.returnOf.id}`} className="hover:underline">
                  {i.returnOf.number}
                </Link>
              </div>
            )}
          </td>
          <td className="px-4 py-3">
            <Link href={`/parties/${i.partyId}`} className="hover:underline">
              {i.party.name}
            </Link>
          </td>
          <td className="px-4 py-3 text-slate-600">{i._count.items}</td>
          <td className="px-4 py-3 tabular-nums text-slate-600">{formatINR(i.cgst + i.sgst + i.igst)}</td>
          <td className={`px-4 py-3 tabular-nums font-medium ${i.status === "CANCELLED" ? "line-through" : ""}`}>{formatINR(i.total)}</td>
        </tr>
      ))}
    </Table>
  );
}
