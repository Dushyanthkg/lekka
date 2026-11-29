import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, PageHeader, Stat, Table } from "@/components/ui";
import { gstMonth, type Section } from "@/lib/gst-report";
import { stateName } from "@/lib/gst";
import { formatDate, formatINR } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { MonthPicker } from "./month-picker";

function recentMonths(n: number) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: d.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
  });
}

export default async function GstReportPage(props: PageProps<"/reports/gst">) {
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/dashboard");
  const months = recentMonths(15);
  const sp = await props.searchParams;
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : months[0].value;
  const r = await gstMonth(s.businessId, month);
  const dl = (section: Section) => `/reports/gst/export?month=${month}&section=${section}`;
  const tax = (x: { igst: number; cgst: number; sgst: number }) => x.igst + x.cgst + x.sgst;

  return (
    <>
      <PageHeader
        title="GST reports"
        subtitle={`${r.business.gstin ? `GSTIN ${r.business.gstin}` : "No GSTIN set (add it in Settings)"} · for your CA's GSTR-1 and GSTR-3B`}
        action={<MonthPicker months={months} value={month} />}
      />

      <div className="mb-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Taxable sales (net of returns)" value={formatINR(r.summary.outward.taxable)} />
        <Stat label="Output tax" value={formatINR(tax(r.summary.outward))} hint={`IGST ${formatINR(r.summary.outward.igst)} · CGST ${formatINR(r.summary.outward.cgst)} · SGST ${formatINR(r.summary.outward.sgst)}`} />
        <Stat label="Input tax on purchases" value={formatINR(tax(r.summary.itc))} hint="From suppliers with a GSTIN" tone="good" />
        <Stat
          label="Estimated tax to pay"
          value={formatINR(Math.max(0, tax(r.summary.net)))}
          hint={tax(r.summary.net) < 0 ? `Credit carried forward ${formatINR(-tax(r.summary.net))}` : "Output tax − input tax"}
          tone="bad"
        />
      </div>
      <p className="mb-6 text-xs text-slate-500">
        Estimate only: your CA must match input tax with GSTR-2B and apply the IGST/CGST/SGST set-off rules.
        {r.summary.itcUnregistered > 0 && ` ${r.summary.itcUnregistered} purchase bill(s) from suppliers without a GSTIN aren't counted.`}
      </p>

      {r.missingHsn > 0 && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {r.missingHsn} HSN summary row(s) have products without an HSN code. Add HSN codes on the{" "}
          <Link href="/products" className="font-medium underline">
            Products
          </Link>{" "}
          page before filing.
        </div>
      )}

      <Section title="B2B invoices (Table 4)" sub="Sales to shops with a GSTIN. One row per invoice per GST rate." href={dl("b2b")} count={r.b2b.length}>
        <Table head={["GSTIN", "Customer", "Invoice", "Date", "Place of supply", "Rate", "Taxable", "Tax"]}>
          {r.b2b.map((x, i) => (
            <tr key={i}>
              <td className="px-4 py-2 font-mono text-xs">{x.gstin}</td>
              <td className="px-4 py-2">{x.name}</td>
              <td className="px-4 py-2">{x.number}</td>
              <td className="px-4 py-2 whitespace-nowrap">{formatDate(x.date)}</td>
              <td className="px-4 py-2">{stateName(x.pos)}</td>
              <td className="px-4 py-2">{x.rate}%</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.taxable)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(tax(x))}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="B2C sales (Table 7)" sub="Sales to shops without a GSTIN, totalled by state and rate." href={dl("b2c")} count={r.b2c.length}>
        <Table head={["Place of supply", "Rate", "Taxable", "IGST", "CGST", "SGST"]}>
          {r.b2c.map((x, i) => (
            <tr key={i}>
              <td className="px-4 py-2">{stateName(x.pos)}</td>
              <td className="px-4 py-2">{x.rate}%</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.taxable)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.igst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.cgst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.sgst)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Credit notes (Table 9B)" sub="Sales returns. They reduce your output tax." href={dl("cdn")} count={r.creditNotes.length}>
        <Table head={["Customer", "GSTIN", "Credit note", "Date", "Against", "Rate", "Taxable", "Tax"]}>
          {r.creditNotes.map((x, i) => (
            <tr key={i}>
              <td className="px-4 py-2">{x.name}</td>
              <td className="px-4 py-2 font-mono text-xs">{x.gstin ?? "Unregistered"}</td>
              <td className="px-4 py-2">{x.number}</td>
              <td className="px-4 py-2 whitespace-nowrap">{formatDate(x.date)}</td>
              <td className="px-4 py-2">{x.against}</td>
              <td className="px-4 py-2">{x.rate}%</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.taxable)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(tax(x))}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="HSN summary (Table 12)" sub="B2B and B2C listed separately, as GSTR-1 now asks. Quantities in each product's base unit." href={dl("hsn")} count={r.hsn.length}>
        <Table head={["Type", "HSN", "UQC", "Qty", "Rate", "Taxable", "IGST", "CGST", "SGST"]}>
          {r.hsn.map((x, i) => (
            <tr key={i}>
              <td className="px-4 py-2">{x.type}</td>
              <td className={`px-4 py-2 ${x.hsn ? "" : "font-medium text-rose-600"}`}>{x.hsn || "Missing"}</td>
              <td className="px-4 py-2">{x.uqc}</td>
              <td className="px-4 py-2 tabular-nums">{x.qty}</td>
              <td className="px-4 py-2">{x.rate}%</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.taxable)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.igst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.cgst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.sgst)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Documents issued (Table 13)" href={dl("docs")} count={r.docSummary.length}>
        <Table head={["Document", "From", "To", "Total", "Cancelled"]}>
          {r.docSummary.map((x) => (
            <tr key={x.kind}>
              <td className="px-4 py-2">{x.kind}</td>
              <td className="px-4 py-2">{x.from || "—"}</td>
              <td className="px-4 py-2">{x.to || "—"}</td>
              <td className="px-4 py-2">{x.total}</td>
              <td className="px-4 py-2">{x.cancelled}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Purchases (input tax credit)" sub="Your CA matches these with GSTR-2B before claiming." href={dl("purchases")} count={r.purchases.length}>
        <Table head={["Supplier", "GSTIN", "Bill", "Date", "Taxable", "IGST", "CGST", "SGST"]}>
          {r.purchases.map((x, i) => (
            <tr key={i}>
              <td className="px-4 py-2">{x.name}</td>
              <td className="px-4 py-2 font-mono text-xs">{x.gstin ?? <span className="font-sans text-amber-700">No GSTIN</span>}</td>
              <td className="px-4 py-2">{x.number}</td>
              <td className="px-4 py-2 whitespace-nowrap">{formatDate(x.date)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.taxable)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.igst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.cgst)}</td>
              <td className="px-4 py-2 tabular-nums">{formatINR(x.sgst)}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}

function Section({ title, sub, href, count, children }: { title: string; sub?: string; href: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">
            {title} <span className="font-normal text-slate-400">({count})</span>
          </h2>
          {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
        <a href={href} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
          ⬇ Download CSV (Excel)
        </a>
      </div>
      {count === 0 ? <Card className="px-4 py-6 text-center text-sm text-slate-500">Nothing this month.</Card> : children}
    </section>
  );
}
