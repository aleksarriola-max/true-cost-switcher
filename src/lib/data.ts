import type { CuratedRow, Quote, VenueKey } from "./price";

export type LoadStatus = { kind: "live"; records: CuratedRow[] } | { kind: "unavailable"; reason: string };

/** Reads curated records from the Worker API. If it does not answer, say so. Never a guess. */
export async function loadCurated(): Promise<LoadStatus> {
  try {
    const res = await fetch("/api/curated");
    if (!res.ok) return { kind: "unavailable", reason: `The data service answered ${res.status}.` };
    const body = (await res.json()) as { records: CuratedRow[] };
    return { kind: "live", records: body.records };
  } catch {
    return { kind: "unavailable", reason: "The data service did not answer." };
  }
}

/** One cached order-book snapshot. Null when the source is down: the receipt then shows the line as unknown. */
export async function loadQuote(venue: VenueKey, pair: string): Promise<Quote | null> {
  try {
    const res = await fetch(`/api/quotes?venue=${venue}&pair=${pair}`);
    if (!res.ok) return null;
    return (await res.json()) as Quote;
  } catch {
    return null;
  }
}

/** A curated field not reviewed in 35 days is stale (Spec v2, section 9). */
export function isStale(lastReviewed: string, now: Date = new Date()): boolean {
  return (now.getTime() - new Date(lastReviewed).getTime()) / 86_400_000 > 35;
}
