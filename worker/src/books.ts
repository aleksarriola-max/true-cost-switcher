// Pure parsers for public order-book responses. No network here, so they are unit-tested with fixtures.
export type Level = [price: string, size: string];
export type Venue = "coinbase" | "kraken" | "binanceus";

export const MAX_LEVELS = 50;

export const PAIRS: Record<string, Record<Venue, string>> = {
  "BTC-USD": { coinbase: "BTC-USD", kraken: "XBTUSD", binanceus: "BTCUSD" },
  "ETH-USD": { coinbase: "ETH-USD", kraken: "ETHUSD", binanceus: "ETHUSD" },
};

export const SOURCE_URL: Record<Venue, (venuePair: string) => string> = {
  coinbase: (p) => `https://api.coinbase.com/api/v3/brokerage/market/product_book?product_id=${p}&limit=${MAX_LEVELS}`,
  kraken: (p) => `https://api.kraken.com/0/public/Depth?pair=${p}&count=${MAX_LEVELS}`,
  binanceus: (p) => `https://api.binance.us/api/v3/depth?symbol=${p}&limit=${MAX_LEVELS}`,
};

export function parseBook(venue: Venue, json: any): { bids: Level[]; asks: Level[] } {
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
