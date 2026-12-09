export interface CuratedRecord {
  record_type: "instrument" | "venue_fee" | "tax_rule";
  key: string;
  data: Record<string, unknown>;
  source_url: string;
  retrieved_at: string;
  last_reviewed: string;
  confidence: "verified" | "secondary" | "unconfirmed";
  notes: string | null;
}

export type LoadStatus = { kind: "live"; records: CuratedRecord[] } | { kind: "unavailable"; reason: string };

/** Reads curated records from the Worker API. If it does not answer, say so. Never a guess. */
export async function loadCurated(): Promise<LoadStatus> {
  try {
    const res = await fetch("/api/curated");
    if (!res.ok) return { kind: "unavailable", reason: `The data service answered ${res.status}.` };
    const body = (await res.json()) as { records: CuratedRecord[] };
    return { kind: "live", records: body.records };
  } catch {
    return { kind: "unavailable", reason: "The data service did not answer." };
  }
}

/** A curated field not reviewed in 35 days is stale (Spec v2, section 9). */
export function isStale(lastReviewed: string, now: Date = new Date()): boolean {
  return (now.getTime() - new Date(lastReviewed).getTime()) / 86_400_000 > 35;
}
