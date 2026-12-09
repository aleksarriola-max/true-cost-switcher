import { describe, expect, it } from "vitest";
import { PAIRS, SOURCE_URL, parseBook } from "../worker/src/books";

describe("parseBook", () => {
  it("parses a Coinbase Advanced product_book", () => {
    const b = parseBook("coinbase", {
      pricebook: { bids: [{ price: "50702.28", size: "0.5" }], asks: [{ price: "50702.29", size: "0.4" }] },
    });
    expect(b.bids[0]).toEqual(["50702.28", "0.5"]);
    expect(b.asks[0]).toEqual(["50702.29", "0.4"]);
  });
  it("parses a Kraken Depth response whatever the result key is", () => {
    const b = parseBook("kraken", {
      result: { XXBTZUSD: { asks: [["50704.50", "1.2", 1765305921]], bids: [["50704.40", "0.8", 1765305920]] } },
    });
    expect(b.asks[0]).toEqual(["50704.50", "1.2"]);
    expect(b.bids[0]).toEqual(["50704.40", "0.8"]);
  });
  it("parses a Binance.US depth response", () => {
    const b = parseBook("binanceus", { bids: [["50707.58", "0.00040"]], asks: [["50707.60", "0.00038"]] });
    expect(b.bids[0]).toEqual(["50707.58", "0.00040"]);
    expect(b.asks[0]).toEqual(["50707.60", "0.00038"]);
  });
  it("returns empty books for an error body instead of throwing", () => {
    for (const v of ["coinbase", "kraken", "binanceus"] as const) {
      const b = parseBook(v, { error: "nope" });
      expect(b.bids).toEqual([]);
      expect(b.asks).toEqual([]);
    }
  });
  it("builds the public endpoints used in Phase 0", () => {
    expect(SOURCE_URL.coinbase(PAIRS["BTC-USD"]!.coinbase)).toContain("product_id=BTC-USD");
    expect(SOURCE_URL.kraken(PAIRS["BTC-USD"]!.kraken)).toContain("pair=XBTUSD");
    expect(SOURCE_URL.binanceus(PAIRS["BTC-USD"]!.binanceus)).toContain("symbol=BTCUSD");
  });
});
