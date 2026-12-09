// Cloudflare Worker: serves the API for True-Cost Switcher. The built app is served by Workers static assets.
//   GET /api/curated                                   curated records (slow, hand-reviewed)
//   GET /api/quotes?venue=coinbase|kraken|binanceus&pair=BTC-USD|ETH-USD   cached order-book snapshot
// GET only: the public is read-only. No exchange key is used and no secret is read by this Worker.
// The user's amount, basis and income never reach it: the browser walks the book.

import { MAX_LEVELS, PAIRS, SOURCE_URL, parseBook, type Venue } from "./books";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const TTL_SECONDS = 60; // crypto quotes: 60 seconds before the stale badge (Spec v2, to confirm)
const RATE_LIMIT_PER_MINUTE = 30; // per IP per isolate; protects the free-tier budget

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

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...extra },
  });

async function curated(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare("SELECT * FROM curated_records ORDER BY record_type, key").all();
  const records = results.map((r: any) => ({ ...r, data: JSON.parse(r.data) }));
  return json({ records });
}

async function quotes(env: Env, url: URL): Promise<Response> {
  const venue = url.searchParams.get("venue") as Venue | null;
  const pair = url.searchParams.get("pair") ?? "BTC-USD";
  if (!venue || !(venue in SOURCE_URL) || !PAIRS[pair]) return json({ error: "bad_request" }, 400);

  const cachedRow: any = await env.DB.prepare("SELECT * FROM live_quotes WHERE venue = ? AND pair = ?").bind(venue, pair).first();
  const shape = (r: any, extra: object) => ({
    venue: r.venue,
    pair: r.pair,
    best_bid: r.best_bid,
    best_ask: r.best_ask,
    bids: JSON.parse(r.bids),
    asks: JSON.parse(r.asks),
    source_url: r.source_url,
    fetched_at: r.fetched_at,
    ...extra,
  });
  const age = cachedRow ? (Date.now() - new Date(cachedRow.fetched_at).getTime()) / 1000 : Infinity;
  if (cachedRow && age < TTL_SECONDS) return json(shape(cachedRow, { stale: false, cached: true }));

  const venuePair = PAIRS[pair]![venue];
  const source = SOURCE_URL[venue](venuePair);
  try {
    const res = await fetch(source, { headers: { accept: "application/json", "user-agent": "true-cost-switcher" } });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    const { bids, asks } = parseBook(venue, await res.json());
    if (!bids.length || !asks.length) throw new Error("empty book");
    const row = {
      venue,
      pair,
      best_bid: Number(bids[0]![0]),
      best_ask: Number(asks[0]![0]),
      bids: JSON.stringify(bids.slice(0, MAX_LEVELS)),
      asks: JSON.stringify(asks.slice(0, MAX_LEVELS)),
      source_url: source,
      fetched_at: new Date().toISOString(),
    };
    await env.DB.prepare(
      `INSERT INTO live_quotes (venue, pair, best_bid, best_ask, bids, asks, source_url, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (venue, pair) DO UPDATE SET best_bid = excluded.best_bid, best_ask = excluded.best_ask,
         bids = excluded.bids, asks = excluded.asks, source_url = excluded.source_url, fetched_at = excluded.fetched_at`,
    )
      .bind(row.venue, row.pair, row.best_bid, row.best_ask, row.bids, row.asks, row.source_url, row.fetched_at)
      .run();
    return json(shape(row, { stale: false, cached: false }));
  } catch (e) {
    console.error("quote fetch failed", venue, pair, String(e));
    // Source down or geo-blocked: last good number with a stale badge, or an unknown line. Never a guess.
    if (cachedRow) return json(shape(cachedRow, { stale: true, cached: true, error: "source_unavailable" }));
    return json({ error: "source_unavailable", venue, pair }, 502);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
    const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
    if (limited(ip)) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    if (url.pathname === "/api/curated") return curated(env);
    if (url.pathname === "/api/quotes") return quotes(env, url);
    return json({ error: "not_found" }, 404);
  },
} satisfies ExportedHandler<Env>;
