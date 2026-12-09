import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluate, type LineSpec, type SwitchInput } from "../src/engine/index.js";
import { D, type Dec } from "../src/engine/money.js";

// Rates up to 5% in whole basis points; tax up to 50%; amounts to cents.
const bps = fc.integer({ min: 0, max: 500 }).map((n) => new D(n).div(10000).toString());
const taxRate = fc.integer({ min: 0, max: 5000 }).map((n) => new D(n).div(10000).toString());
const cents = (lo: number, hi: number) => fc.integer({ min: lo, max: hi }).map((n) => new D(n).div(100).toFixed(2));
const lineSpec: fc.Arbitrary<LineSpec | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant({ state: "na", reason: "not applicable" } as LineSpec),
  bps.map((rate): LineSpec => ({ rate })),
  cents(0, 5000).map((usd): LineSpec => ({ usd })),
);

const sellIds = ["X1", "X2", "X3", "X4", "X5", "X6"] as const;
const buyIds = ["Y1", "Y2", "Y3", "Y4", "Y5"] as const;

const switchInput = fc
  .record({
    amount: cents(100_00, 5_000_000_00),
    basis: cents(0, 5_000_000_00),
    rate: taxRate,
    account: fc.constantFrom("taxable", "taxable", "advantaged") as fc.Arbitrary<"taxable" | "advantaged">,
    lossUsable: fc.constantFrom("yes", "no") as fc.Arbitrary<"yes" | "no">,
    fX: bps,
    fY: bps,
    sell: fc.tuple(...sellIds.map(() => lineSpec)),
    buy: fc.tuple(...buyIds.map(() => lineSpec)),
  })
  .map((r): SwitchInput => {
    const sell: SwitchInput["sell"] = {};
    const buy: SwitchInput["buy"] = {};
    sellIds.forEach((id, i) => {
      const s = r.sell[i];
      if (s) sell[id] = s;
    });
    buyIds.forEach((id, i) => {
      const s = r.buy[i];
      if (s) buy[id] = s;
    });
    return {
      amount: r.amount,
      holdingYears: "5",
      fX: r.fX,
      fY: r.fY,
      sell,
      buy,
      tax:
        r.account === "advantaged"
          ? { account: "advantaged" }
          : { account: "taxable", basis: r.basis, rate: r.rate, lossUsable: r.lossUsable },
    };
  });

const sumOf = (lines: { state: string; value?: string }[]): Dec =>
  lines.reduce((acc, l) => (l.state === "value" || l.state === "zero" ? acc.plus(new D(l.value as string)) : acc), new D(0));

const runs = { numRuns: 400 };

describe("Invariants (property tests)", () => {
  it("1. C equals the sum of the rounded lines in state value or zero", () => {
    fc.assert(
      fc.property(switchInput, (input) => {
        const v = evaluate(input);
        expect(v.C).not.toBeNull();
        expect(new D(v.C as string).eq(sumOf(v.lines))).toBe(true);
      }),
      runs,
    );
  });

  it("2. When T >= 0, A - V_Y equals C exactly", () => {
    fc.assert(
      fc.property(switchInput, (input) => {
        const v = evaluate(input);
        const T = v.lines.find((l) => l.id === "T");
        const t = new D((T?.value ?? "0") as string);
        if (t.gte(0)) {
          expect(new D(input.amount).minus(new D(v.VY as string)).eq(new D(v.C as string))).toBe(true);
        }
      }),
      runs,
    );
  });

  it("3. n/a lines never enter any sum", () => {
    fc.assert(
      fc.property(switchInput, (input) => {
        const v = evaluate(input);
        const na = v.lines.filter((l) => l.state === "na");
        for (const l of na) expect(l.value).toBeUndefined();
        const withoutNa = v.lines.filter((l) => l.state !== "na");
        expect(new D(v.C as string).eq(sumOf(withoutNa))).toBe(true);
        // Declaring a left-out line as an explicit n/a changes nothing.
        const explicit: SwitchInput = { ...input, sell: { ...input.sell, X2: input.sell?.X2 ?? { state: "na", reason: "n/a" } } };
        expect(evaluate(explicit).C).toBe(v.C);
      }),
      runs,
    );
  });

  it("4. Raising A never lowers C", () => {
    fc.assert(
      fc.property(switchInput, fc.integer({ min: 1, max: 100_000 }), (input, extra) => {
        const bigger = { ...input, amount: new D(input.amount).plus(extra).toFixed(2) };
        const c1 = new D(evaluate(input).C as string);
        const c2 = new D(evaluate(bigger).C as string);
        expect(c2.gte(c1)).toBe(true);
      }),
      runs,
    );
  });

  it("5. A tax-advantaged account gives T = 0", () => {
    fc.assert(
      fc.property(switchInput, (input) => {
        const adv: SwitchInput = { ...input, tax: { account: "advantaged" } };
        const T = evaluate(adv).lines.find((l) => l.id === "T");
        expect(T?.state).toBe("zero");
        expect(T?.value).toBe("0.00");
        expect(T?.reason).toBeTruthy();
      }),
      runs,
    );
  });

  it("every zero or n/a line carries a reason", () => {
    fc.assert(
      fc.property(switchInput, (input) => {
        for (const l of evaluate(input).lines) {
          if (l.state === "zero" || l.state === "na") expect(l.reason).toBeTruthy();
        }
      }),
      runs,
    );
  });
});
