import { describe, expect, it } from "vitest";
import { midPrice, walkBook, type Level } from "../src/engine/book.js";

// Synthetic book shaped like the Binance.US snapshot in Phase 0: a tiny touch, then deeper levels.
const asks: Level[] = [
  ["50707.60", "0.00038"],
  ["50707.70", "0.05"],
  ["50708.10", "0.10"],
  ["50709.00", "0.50"],
];
const bids: Level[] = [
  ["50707.58", "0.00040"],
  ["50707.00", "0.20"],
  ["50706.00", "1.00"],
];
const mid = midPrice("50707.58", "50707.60");

describe("walkBook", () => {
  it("fills inside the first level with no slippage", () => {
    const w = walkBook(asks, "10", "buy", mid);
    expect(w.slippageUsd).toBe("0.00");
    expect(w.insufficientDepth).toBe(false);
    expect(w.filledUsd).toBe("10.00");
  });

  it("walks several levels for a $10,000 buy and pays above the touch", () => {
    const w = walkBook(asks, "10000", "buy", mid);
    expect(w.insufficientDepth).toBe(false);
    expect(w.filledUsd).toBe("10000.00");
    expect(Number(w.avgPrice)).toBeGreaterThan(50707.6);
    expect(Number(w.slippageUsd)).toBeGreaterThan(0);
    expect(Number(w.costBeyondMidUsd)).toBeGreaterThanOrEqual(Number(w.slippageUsd));
  });

  it("sells below the touch and flags a book too shallow for the size", () => {
    const w = walkBook(bids, "10000000", "sell", mid);
    expect(w.insufficientDepth).toBe(true);
    expect(Number(w.avgPrice)).toBeLessThan(50707.58);
    expect(Number(w.filledUsd)).toBeLessThan(10000000);
  });

  it("mid price is exact", () => {
    expect(midPrice("50707.58", "50707.60")).toBe("50707.59");
  });

  it("rejects an empty book", () => {
    expect(() => walkBook([], "100", "buy", "1")).toThrow();
  });
});
