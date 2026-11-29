// Helpers to catch near-duplicate labels ("Britannia" / "britania" / "Brit").
// Safe to import from client components.

/** Lowercase letters and digits only: "Sri Lakshmi & Co." → "srilakshmico". */
export const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The existing label that `value` probably means, or null.
 * Matches: same letters ignoring case/spaces/punctuation, a short form ("Brit" → "Britannia"),
 * or a small typo ("Britania" → "Britannia").
 * Returns null when `value` is already exactly one of the existing labels.
 */
export function findSimilar(value: string, existing: readonly string[]): string | null {
  const v = value.trim();
  if (!v || existing.includes(v)) return null;
  const n = normalizeName(v);
  if (n.length < 3) return null;

  let best: { name: string; score: number } | null = null;
  for (const e of existing) {
    const en = normalizeName(e);
    if (!en) continue;
    let score = 0;
    if (en === n) score = 3;
    else if (en.startsWith(n) || n.startsWith(en)) score = Math.min(en.length, n.length) >= 3 ? 2 : 0;
    else if (Math.min(en.length, n.length) >= 5 && editDistance(n, en) <= 2) score = 1;
    else if (Math.min(en.length, n.length) >= 4 && editDistance(n, en) <= 1) score = 1;
    if (score > (best?.score ?? 0)) best = { name: e, score };
  }
  return best?.name ?? null;
}
