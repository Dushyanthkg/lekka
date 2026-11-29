import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/money";

describe("amount in words (Indian numbering)", () => {
  it.each([
    [0, "Rupees Zero Only"],
    [100, "Rupees One Only"],
    [273700, "Rupees Two Thousand Seven Hundred Thirty Seven Only"],
    [10050, "Rupees One Hundred and Fifty Paise Only"],
    [10250050, "Rupees One Lakh Two Thousand Five Hundred and Fifty Paise Only"],
    [1234567800, "Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only"],
    [1900, "Rupees Nineteen Only"],
  ])("%i paise → %s", (p, words) => expect(amountInWords(p)).toBe(words));
});
