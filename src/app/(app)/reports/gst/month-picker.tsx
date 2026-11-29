"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui";

export function MonthPicker({ months, value }: { months: { value: string; label: string }[]; value: string }) {
  const router = useRouter();
  return (
    <Select value={value} onChange={(e) => router.push(`/reports/gst?month=${e.target.value}`)} className="w-48">
      {months.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </Select>
  );
}
