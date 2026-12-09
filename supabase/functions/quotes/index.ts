// Edge Function: public order-book snapshots for Coinbase, Kraken and Binance.US.
// No exchange key is needed. The service-role key is read from the function's own environment
// (never from client code) and is used only to cache the snapshot in live_quotes.
// The browser walks the book at the user's size; the user's amount never reaches this function.
//
// GET /quotes?venue=coinbase|kraken|binanceus&pair=BTC-USD|ETH-USD
// Deploy: supabase functions deploy quotes

import { createClient } from "npm:@supabase/supabase-js@2";

type Level = [string, string];
type Venue = "coinbase" | "kraken" | "binanceus";

const TTL_SECONDS = 60; // crypto quotes: 60 seconds before the stale badge (Spec v2, to confirm)
const MAX_LEVELS = 50;
const RATE_LIMIT_PER_MINUTE = 30; // per IP, in memory; protects the free-tier budget

const PAIRS: Record<string, Record<Venue, string>> = {
  "BTC-USD": { coinbase: "BTC-USD", kraken: "XBTUSD", binanceus: "BTCUSD" },
  "ETH-USD": { coinbase: "ETH-USD", kraken: "ETHUSD", binanceus: "ETHUSD" },
};

const SOURCE_URL: Record<Venue, (p: string) => string> = {
  coinbase: (p) => `https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${p}&limit=${MAX_LEVELS}`,
  kraken: (p) => `https://api.kraken.com/0/public/Depth?pair=${p}&count=${MAX_LEVELS}`,
  binanceus: (p) => `https://api.binance.us/api/v3/depth?symbol=${p}&limit=${MAX_LEVELS}`,
};

const hits = new Map<string, { count: number; resetAt: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  h.count += 1;
  return h.count > RATE_LIMIT_PER_MINUTE;
}

function parseBook(venue: Venue, json: any): { bids: Level[]; asks: Level[] } {
  if (venue === "coinbase") {
    const book = json?.pricebook;
    return {
      bids: (book?.bids ?? []).map((l: any) => [String(l.price), String(l.size)] as Level),
      asks: (book?.asks ?? []).map((l: any) => [String(l.price), String(l.size)] as Level),
    };
  }
  if (venue === "kraken") {
    const first = json?.result ? (Object.values(json.result)[0] as any) : null;
    return {
      bids: (first?.bids ?? []).map((l: any) => [String(l[0]), String(l[1])] as Level),
      asks: (first?.asks ?? []).map((l: any) => [String(l[0]), String(l[1])] as Level),
    };
  }
  return {
    bids: (json?.bids ?? []).map((l: any) => [String(l[0]), String(l[1])] as Level),
    asks: (json?.asks ?? []).map((l: any) => [String(l[0]), String(l[1])] as Level),
  };
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "access-control-allow-origin": "*", ...extra },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type" },
    });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (limited(ip)) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });

  const url = new URL(req.url);
  const venue = url.searchParams.get("venue") as Venue | null;
  const pair = url.searchParams.get("pair") ?? "BTC-USD";
  if (!venue || !(venue in SOURCE_URL) || !PAIRS[pair]) return json({ error: "bad_request" }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Cache first.
  const { data: cached } = await supabase.from("live_quotes").select("*").eq("venue", venue).eq("pair", pair).maybeSingle();
  const ageSeconds = cached ? (Date.now() - new Date(cached.fetched_at).getTime()) / 1000 : Infinity;
  if (cached && ageSeconds < TTL_SECONDS) {
    return json({ ...cached, stale: false, cached: true });
  }

  // Cache miss: fetch the exchange.
  const venuePair = PAIRS[pair]![venue];
  const source = SOURCE_URL[venue](venuePair);
  try {
    const res = await fetch(source, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    const { bids, asks } = parseBook(venue, await res.json());
    if (!bids.length || !asks.length) throw new Error("empty book");
    const row = {
      venue,
      pair,
      best_bid: Number(bids[0]![0]),
      best_ask: Number(asks[0]![0]),
      bids: bids.slice(0, MAX_LEVELS),
      asks: asks.slice(0, MAX_LEVELS),
      source_url: source,
      fetched_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("live_quotes").upsert(row, { onConflict: "venue,pair" });
    if (error) console.error("cache write failed", error.message);
    return json({ ...row, stale: false, cached: false });
  } catch (e) {
    console.error("quote fetch failed", venue, pair, String(e));
    // Source down or geo-blocked: last good number with a stale badge, or an unknown line. Never a guess.
    if (cached) return json({ ...cached, stale: true, cached: true, error: "source_unavailable" });
    return json({ error: "source_unavailable", venue, pair }, 502);
  }
});
