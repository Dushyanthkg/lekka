// Display labels shared by server and client components.

export const ADJUSTMENT_REASONS = [
  { value: "COUNT_CORRECTION", label: "Counting / entry mistake" },
  { value: "DAMAGED", label: "Damaged" },
  { value: "EXPIRED", label: "Expired" },
  { value: "THEFT", label: "Missing / theft" },
  { value: "FOUND", label: "Extra stock found" },
  { value: "OTHER", label: "Other" },
] as const;

export function reasonLabel(v?: string | null) {
  return ADJUSTMENT_REASONS.find((r) => r.value === v)?.label ?? "";
}
