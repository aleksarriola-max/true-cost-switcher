import { supabase } from "./supabase";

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

export type LoadStatus =
  | { kind: "live"; records: CuratedRecord[] }
  | { kind: "snapshot"; records: CuratedRecord[]; snapshotAt: string }
  | { kind: "unavailable"; reason: string };

/** Live read from Supabase; on failure fall back to the static last-known-good snapshot; otherwise say so. Never a guess. */
export async function loadCurated(): Promise<LoadStatus> {
  if (supabase) {
    const { data, error } = await supabase.from("curated_records").select("*").order("record_type").order("key");
    if (!error && data) return { kind: "live", records: data as CuratedRecord[] };
  }
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}snapshot.json`);
    if (res.ok) {
      const snap = (await res.json()) as { snapshotAt: string; records: CuratedRecord[] };
      return { kind: "snapshot", records: snap.records, snapshotAt: snap.snapshotAt };
    }
  } catch {
    /* fall through */
  }
  return { kind: "unavailable", reason: supabase ? "The data service did not answer and no snapshot is published yet." : "No data service is configured." };
}

/** A curated field not reviewed in 35 days is stale (Spec v2, section 9). */
export function isStale(lastReviewed: string, now: Date = new Date()): boolean {
  return (now.getTime() - new Date(lastReviewed).getTime()) / 86_400_000 > 35;
}
