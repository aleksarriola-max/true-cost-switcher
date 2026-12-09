import { describe, expect, it } from "vitest";
import { classify, evaluate, type SwitchInput } from "../src/engine/index.js";
import { D } from "../src/engine/money.js";

const line = (v: ReturnType<typeof evaluate>, id: string) => {
  const l = v.lines.find((x) => x.id === id);
  if (!l) throw new Error(`no line ${id}`);
  return l;
};
const derived = (v: ReturnType<typeof evaluate>, id: string) => {
  const l = v.derived.find((x) => x.id === id);
  if (!l) throw new Error(`no derived line ${id}`);
  return l;
};

// Vector 1 inputs: $10,000 BTC to a spot Bitcoin ETF.
const vector1 = (over: Partial<SwitchInput> = {}): SwitchInput => ({
  amount: "10000",
  holdingYears: "5",
  fX: "0",
  fY: "0.0025",
  sell: { X1: { rate: "0.0025" }, X3: { rate: "0.0005" }, X4: { rate: "0" } },
  buy: { Y1: { rate: "0" }, Y2: { rate: "0.0002" }, Y3: { rate: "0" } },
  tax: { account: "taxable", basis: "6000", rate: "0.15" },
  ...over,
});

// Vector 2 inputs: $50,000 mutual fund to an ETF.
const vector2 = (over: Partial<SwitchInput> = {}): SwitchInput => ({
  amount: "50000",
  holdingYears: "10",
  fX: "0.0075",
  fY: "0.0009",
  sell: { X3: { rate: "0.0002" } },
  buy: { Y2: { rate: "0.0002" } },
  tax: { account: "taxable", basis: "40000", rate: "0.15" },
  ...over,
});

describe("Vector 1: $10,000 BTC to a spot Bitcoin ETF", () => {
  const v = evaluate(vector1());
  it("matches every line to the cent", () => {
    expect(line(v, "X1").value).toBe("25.00");
    expect(line(v, "X3").value).toBe("5.00");
    expect(derived(v, "P").value).toBe("9970.00");
    expect(line(v, "T").value).toBe("595.50");
    expect(derived(v, "CASH_Y").value).toBe("9374.50");
    expect(line(v, "Y2").value).toBe("1.87");
    expect(derived(v, "V_Y").value).toBe("9372.63");
    expect(v.C).toBe("627.37");
    expect(v.S).toBe("-23.43");
  });
  it("is NEVER with TAX_DOMINANT", () => {
    expect(v.class).toBe("NEVER");
    expect(v.flags).toContain("TAX_DOMINANT");
    expect(v.headline).toContain("23.43");
    expect(v.rulesFired).toHaveLength(1);
  });
});

describe("Vector 2: $50,000 mutual fund to an ETF", () => {
  const v10 = evaluate(vector2());
  it("matches every line to the cent", () => {
    expect(line(v10, "X3").value).toBe("10.00");
    expect(derived(v10, "P").value).toBe("49990.00");
    expect(line(v10, "T").value).toBe("1498.50");
    expect(derived(v10, "CASH_Y").value).toBe("48491.50");
    expect(line(v10, "Y2").value).toBe("9.70");
    expect(derived(v10, "V_Y").value).toBe("48481.80");
    expect(v10.C).toBe("1518.20");
    expect(v10.S).toBe("319.98");
    expect(v10.tStarYears).toBe("4.74");
    expect(v10.tStarMonths).toBe(57);
  });
  it("H = 10 is PAYS_BACK, N = +1,681.60, TAX_DOMINANT", () => {
    expect(v10.class).toBe("PAYS_BACK");
    expect(v10.N).toBe("1681.60");
    expect(v10.flags).toContain("TAX_DOMINANT");
  });
  it("H = 2 is NOT_WITHIN_HORIZON, N = -878.24, payback 57 months against 24", () => {
    const v2 = evaluate(vector2({ holdingYears: "2" }));
    expect(v2.class).toBe("NOT_WITHIN_HORIZON");
    expect(v2.N).toBe("-878.24");
    expect(v2.headline).toContain("57 months");
    expect(v2.headline).toContain("24-month");
    expect(v2.flags).toContain("TAX_DOMINANT");
  });
});

describe("Vector 3: usable loss, BTC to ETF", () => {
  const base = vector1({ tax: { account: "taxable", basis: "14000", rate: "0.15", lossUsable: "yes" } });
  it("C = -572.51 and S = -24.92", () => {
    const v = evaluate(base);
    expect(line(evaluate(base), "T").value).toBe("-604.50");
    expect(line(v, "Y2").value).toBe("1.99");
    expect(v.C).toBe("-572.51");
    expect(v.S).toBe("-24.92");
    expect(v.flags).toContain("LOSS_USABILITY_ASSUMED");
    expect(v.flags).not.toContain("TAX_DOMINANT");
  });
  it("H = 5: PAYS_BACK, ahead 447.91, lead ends in year 22.97", () => {
    const v = evaluate(base);
    expect(v.class).toBe("PAYS_BACK");
    expect(v.N).toBe("447.91");
    expect(v.headline).toContain("$447.91");
    expect(v.headline).toContain("year 22.97");
  });
  it("H = 30: NEVER, N = -175.09", () => {
    const v = evaluate({ ...base, holdingYears: "30" });
    expect(v.class).toBe("NEVER");
    expect(v.N).toBe("-175.09");
  });
  it("a loss is not invested in Y", () => {
    expect(derived(evaluate(base), "CASH_Y").value).toBe("9970.00");
  });
});

describe("Vector 4: Vector 2 inside an IRA", () => {
  const v = evaluate(vector2({ holdingYears: "0.1", tax: { account: "advantaged" } }));
  it("T = 0 with a reason, C = 20.00, S = 329.87", () => {
    expect(line(v, "T").state).toBe("zero");
    expect(line(v, "T").reason).toBeTruthy();
    expect(v.C).toBe("20.00");
    expect(v.S).toBe("329.87");
  });
  it("pays back in under 1 month", () => {
    expect(v.class).toBe("PAYS_BACK");
    expect(v.headline).toBe("Pays back in under 1 month");
  });
});

describe("Vector 5: Vector 2, short-term", () => {
  const v = evaluate(vector2({ tax: { account: "taxable", basis: "40000", rate: "0.24" } }));
  it("C = 2,417.12, S = 314.05, payback 92 months, PAYS_BACK at H = 10", () => {
    expect(v.C).toBe("2417.12");
    expect(v.S).toBe("314.05");
    expect(v.tStarMonths).toBe(92);
    expect(v.class).toBe("PAYS_BACK");
  });
});

describe("Vector 6: Vector 2, unknown basis", () => {
  const v = evaluate(vector2({ tax: { account: "taxable", basis: "unknown", rate: "0.15" } }));
  it("shows low and high ends to the cent", () => {
    expect(v.range?.low.C).toBe("20.00");
    expect(v.range?.high.C).toBe("7517.00");
    expect(v.range?.low.S).toBe("329.87");
    expect(v.range?.high.S).toBe("280.39");
    expect(v.range?.low.N).toBe("3278.70");
    expect(v.range?.high.N).toBe("-4713.10");
  });
  it("is DEPENDS and names the input that causes the spread", () => {
    expect(v.class).toBe("DEPENDS");
    expect(v.headline).toContain("cost basis");
    expect(v.range?.causes).toEqual(["cost basis"]);
    expect(v.flags).toContain("ESTIMATE");
  });
  it("the T line carries a range", () => {
    expect(line(v, "T").range).toEqual(["0.00", "7498.50"]);
  });
});

describe("Vector 7: exact boundary", () => {
  it("C = 1,200, S = 300, H = 4 gives N = 0, so NOT_WITHIN_HORIZON", () => {
    const r = classify(new D("1200"), new D("300"), new D("4"));
    expect(r.N.toFixed(2)).toBe("0.00");
    expect(r.class).toBe("NOT_WITHIN_HORIZON");
  });
  it("N exactly zero with S <= 0 is NEVER", () => {
    expect(classify(new D("0"), new D("0"), new D("4")).class).toBe("NEVER");
  });
});

describe("Vector 8: fund as X", () => {
  const withNa = evaluate(vector2({ sell: { X3: { rate: "0.0002" }, X5: { state: "na", reason: "X is a fund held at the fund company" } } }));
  it("X5 is state na, not zero, and is not in the sum", () => {
    const x5 = line(withNa, "X5");
    expect(x5.state).toBe("na");
    expect(x5.value).toBeUndefined();
    expect(x5.reason).toBeTruthy();
  });
  it("an explicit zero is a different state from n/a", () => {
    const withZero = evaluate(vector2({ sell: { X3: { rate: "0.0002" }, X5: { usd: "0" } } }));
    expect(line(withZero, "X5").state).toBe("zero");
    expect(withZero.C).toBe(withNa.C);
  });
  it("an n/a line left out of the input is n/a too", () => {
    expect(line(evaluate(vector2()), "X5").state).toBe("na");
  });
});

describe("Vector 9: size flag", () => {
  const withA = (a: string) =>
    evaluate({
      amount: a,
      holdingYears: "5",
      fX: "0",
      fY: "0.0025",
      tax: { account: "advantaged" },
      context: { avgDailyVolume: "20000000" },
    });
  it("fires at $250,000 (1.25% of ADV)", () => {
    expect(withA("250000").flags).toContain("SIZE");
  });
  it("does not fire at $100,000 (0.5%)", () => {
    expect(withA("100000").flags).not.toContain("SIZE");
  });
  it("does not fire at exactly 1%", () => {
    expect(withA("200000").flags).not.toContain("SIZE");
  });
});

describe("Vector 10: unknown required line", () => {
  const v = evaluate(vector1({ buy: { Y1: { rate: "0" }, Y2: { state: "unknown" }, Y3: { rate: "0" } } }));
  it("is INCOMPLETE and names the missing line", () => {
    expect(v.class).toBe("INCOMPLETE");
    expect(v.missing).toEqual(["Y2"]);
    expect(v.headline).toContain("Y2");
  });
  it("shows no payback, totals or N", () => {
    expect(v.C).toBeNull();
    expect(v.S).toBeNull();
    expect(v.N).toBeNull();
    expect(v.tStarMonths).toBeNull();
  });
  it("missing tax inputs also make it INCOMPLETE", () => {
    const t = evaluate({ ...vector1(), tax: { account: "taxable" } });
    expect(t.class).toBe("INCOMPLETE");
    expect(t.missing).toEqual(["T"]);
  });
});

describe("Other rules from Spec v2", () => {
  it("swapping X and Y flips the fee-rate difference", () => {
    const a = evaluate(vector1({ tax: { account: "advantaged" } }));
    const b = evaluate(vector1({ fX: "0.0025", fY: "0", tax: { account: "advantaged" } }));
    expect(new D(a.S as string).isNegative()).toBe(true);
    expect(new D(b.S as string).isPositive()).toBe(true);
  });
  it("no holding time returns payback only and asks for H", () => {
    const { holdingYears: _h, ...rest } = vector2();
    void _h;
    const v = evaluate(rest);
    expect(v.class).toBeNull();
    expect(v.needs).toEqual(["holdingYears"]);
    expect(v.tStarMonths).toBe(57);
  });
  it("non-US holders get no tax line in the sum", () => {
    const v = evaluate(vector2({ tax: { account: "non_us" } }));
    expect(line(v, "T").state).toBe("na");
    expect(v.C).toBe("20.00");
  });
  it("a usable-loss 'unsure' answer gives a range and fires LOSS_USABILITY_ASSUMED", () => {
    const v = evaluate(vector1({ tax: { account: "taxable", basis: "14000", rate: "0.15", lossUsable: "unsure" } }));
    expect(v.range?.low.C).toBe("-572.51");
    expect(v.range?.high.C).toBe("31.99");
    expect(v.flags).toContain("LOSS_USABILITY_ASSUMED");
    expect(v.flags).toContain("ESTIMATE");
  });
  it("a loss that is not usable is T = 0 with a reason", () => {
    const v = evaluate(vector1({ tax: { account: "taxable", basis: "14000", rate: "0.15", lossUsable: "no" } }));
    expect(line(v, "T").state).toBe("zero");
    expect(line(v, "T").reason).toContain("Loss not usable");
    expect(v.flags).not.toContain("LOSS_USABILITY_ASSUMED");
  });
  it("WASH_SALE_RISK fires for a security loss into a substantially identical Y", () => {
    const v = evaluate(
      vector1({
        tax: { account: "taxable", basis: "14000", rate: "0.15", lossUsable: "yes" },
        context: { xIsSecurity: true, ySubstantiallyIdentical: true },
      }),
    );
    expect(v.flags).toContain("WASH_SALE_RISK");
  });
  it("WAIVER_ENDS fires when a fee changes inside H", () => {
    const inside = evaluate(vector1({ context: { feeChanges: [{ side: "Y", atYears: "1" }] } }));
    const outside = evaluate(vector1({ context: { feeChanges: [{ side: "Y", atYears: "6" }] } }));
    expect(inside.flags).toContain("WAIVER_ENDS");
    expect(outside.flags).not.toContain("WAIVER_ENDS");
  });
  it("ELIGIBILITY fires for qualified-only products and for amounts below a minimum", () => {
    expect(evaluate(vector1({ context: { eligibility: { qualifiedOnly: true } } })).flags).toContain("ELIGIBILITY");
    expect(evaluate(vector1({ context: { eligibility: { minimum: "5000000" } } })).flags).toContain("ELIGIBILITY");
    expect(evaluate(vector1({ context: { eligibility: { minimum: "1000" } } })).flags).not.toContain("ELIGIBILITY");
  });
  it("STALE_CURATED fires after 35 days and the line is marked stale", () => {
    const mk = (asOf: string) =>
      evaluate(
        vector1({
          sell: { X1: { rate: "0.0025", kind: "curated", asOf, source: { name: "Fee schedule" } }, X3: { rate: "0.0005" }, X4: { rate: "0" } },
          context: { now: "2026-12-09" },
        }),
      );
    const old = mk("2026-10-01");
    expect(old.flags).toContain("STALE_CURATED");
    expect(old.flags).toContain("ESTIMATE");
    expect(line(old, "X1").stale).toBe(true);
    expect(mk("2026-11-20").flags).not.toContain("STALE_CURATED");
  });
  it("deferral line is informational; DEFERRAL_FLIPS fires when the class would change", () => {
    const v = evaluate(vector2({ holdingYears: "2", context: { deferralGrowth: "0.07" } }));
    expect(v.class).toBe("NOT_WITHIN_HORIZON");
    expect(v.deferral?.growthLost).toBe("217.13");
    expect(v.deferral?.C).toBe("236.83");
    expect(v.deferral?.class).toBe("PAYS_BACK");
    expect(v.flags).toContain("DEFERRAL_FLIPS");
  });
  it("UNPRICED fires when staking is excluded", () => {
    expect(evaluate(vector1({ context: { stakingExcluded: true } })).flags).toContain("UNPRICED");
  });
  it("rejects a non-numeric amount and a duplicate rate/usd", () => {
    expect(() => evaluate(vector1({ amount: "abc" }))).toThrow();
    expect(() => evaluate(vector1({ sell: { X1: { rate: "0.01", usd: "5" } } }))).toThrow();
  });
  it("decimal math does not drift (0.1 + 0.2 style inputs)", () => {
    const v = evaluate({
      amount: "0.30",
      holdingYears: "1",
      fX: "0",
      fY: "0",
      sell: { X5: { usd: "0.10" }, X6: { usd: "0.20" } },
      tax: { account: "advantaged" },
    });
    expect(v.C).toBe("0.30");
  });
});

describe("Phase 3 engine additions", () => {
  it("a tax-free conversion sets T = 0 with a reason and C = 0 when nothing is sold or bought", () => {
    const na = (reason: string) => ({ state: "na" as const, reason });
    const v = evaluate({
      amount: "10000",
      holdingYears: "5",
      fX: "0.0004",
      fY: "0.0003",
      sell: { X1: na("conversion"), X3: na("conversion") },
      buy: { Y2: na("conversion") },
      tax: { account: "conversion" },
    });
    expect(line(v, "T").state).toBe("zero");
    expect(line(v, "T").reason).toContain("Confirm");
    expect(v.C).toBe("0.00");
    expect(v.S).toBe("1.00");
    expect(v.class).toBe("PAYS_BACK");
    expect(v.headline).toBe("Pays back at once; ahead by $5.00");
  });
  it("Stage 1 (tax skipped) is a fees-only receipt: T is n/a and out of the sum", () => {
    const v = evaluate(vector2({ tax: { account: "skipped" } }));
    expect(line(v, "T").state).toBe("na");
    expect(line(v, "T").reason).toContain("fees only");
    expect(v.C).toBe("20.00");
  });
  it("shows the annual rates as receipt lines with source and date, and flags a stale curated rate", () => {
    const v = evaluate(
      vector2({
        context: { now: "2026-12-09" },
        feeMeta: {
          fX: { kind: "curated", asOf: "2025-04-29", source: { name: "Prospectus", url: "https://example.org/p" } },
          fY: { kind: "curated", asOf: "2026-12-09" },
        },
      }),
    );
    const fx = v.derived.find((l) => l.id === "F_X")!;
    expect(fx.inputs.rate).toBe("0.75%");
    expect(fx.stale).toBe(true);
    expect(fx.source?.name).toBe("Prospectus");
    expect(v.flags).toContain("STALE_CURATED");
    expect(v.derived.find((l) => l.id === "F_Y")!.stale).toBeUndefined();
  });
});
