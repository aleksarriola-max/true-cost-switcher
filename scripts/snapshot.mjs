// Writes public/snapshot.json (the static last-known-good snapshot) from the public curated table.
// Run on a schedule or after curation. Uses the public anon key only.
import { writeFileSync } from "node:fs";

const url = process.env.VITE_SUPABASE_URL;
const anon = process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !anon) { console.error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY"); process.exit(1); }

const res = await fetch(`${url}/rest/v1/curated_records?select=*&order=record_type,key`, {
  headers: { apikey: anon, authorization: `Bearer ${anon}` },
});
if (!res.ok) { console.error("Snapshot failed:", res.status); process.exit(1); }
const records = await res.json();
if (!records.length) { console.error("No records returned; not overwriting the snapshot."); process.exit(1); }
writeFileSync("public/snapshot.json", JSON.stringify({ snapshotAt: new Date().toISOString(), records }, null, 2));
console.log(`Wrote ${records.length} records.`);
