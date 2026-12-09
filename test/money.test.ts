import { describe, expect, it } from "vitest";
import { cents, money, usd } from "../src/engine/money.js";

describe("rounding: cents, half up (ties away from zero)", () => {
  it("rounds ties away from zero", () => {
    expect(money("0.125")).toBe("0.13");
    expect(money("-0.125")).toBe("-0.13");
    expect(money("2.675")).toBe("2.68");
    expect(money("1.8749")).toBe("1.87");
    expect(money("1.994")).toBe("1.99");
  });
  it("never shows negative zero", () => {
    expect(money("-0.001")).toBe("0.00");
    expect(usd("-0.001")).toBe("$0.00");
  });
  it("formats headline dollars", () => {
    expect(usd("1234567.891")).toBe("$1,234,567.89");
    expect(usd("-23.43")).toBe("-$23.43");
    expect(cents("10").toFixed(2)).toBe("10.00");
  });
});
