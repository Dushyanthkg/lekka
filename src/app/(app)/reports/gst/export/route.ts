import { type NextRequest } from "next/server";
import { SECTIONS, gstMonth, toCsv, type Section } from "@/lib/gst-report";
import { requireSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  const s = await requireSession();
  if (s.role === "STAFF") return new Response("Not allowed", { status: 403 });
  const month = req.nextUrl.searchParams.get("month") ?? "";
  const section = req.nextUrl.searchParams.get("section") as Section;
  if (!/^\d{4}-\d{2}$/.test(month) || !SECTIONS.includes(section)) return new Response("Bad request", { status: 400 });
  const report = await gstMonth(s.businessId, month);
  // BOM so Excel opens the ₹-free UTF-8 text with the right encoding.
  return new Response("﻿" + toCsv(report, section), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gst-${section}-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
