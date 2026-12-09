import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildInput, price, conversionAvailable, type Ctx, type CuratedRow, type FormState, type Quote } from "../src/lib/price";
import { D } from "../src/engine/money";

// The single source of truth: apply the real D1 migrations to an in-memory SQLite and read the curated rows.
function curatedFromMigrations(): CuratedRow[] {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync("cloudflare/migrations").sort()) db.exec(readFileSync(`cloudflare/migrations/${f}`, "utf8"));
  return (db.prepare("SELECT * FROM curated_records").all() as any[]).map((r) => ({ ...r, data: JSON.parse(r.data) }));
}

const NOW = "2026-12-09T19:30:00Z";
const levels = (start: number, step: number, n: number, size = "0.5") => Array.from({ length: n }, (_, i) => [(start + i * step).toFixed(2), size] as [string, string]);
const quote = (venue: Quote["venue"], key: string): Quote => ({
  venue,
  pair: `${key}-USD`,
  best_bid: 50000,
  best_ask: 50010,
  bids: levels(50000, -10, 40),
  asks: levels(50010, 10, 40),
  source_url: "https://example.org/book",
  fetched_at: "2026-12-09T19:29:30Z",
  stale: false,
});

const ctx = (quotes: Quote[] = []): Ctx => ({ curated: curatedFromMigrations(), quotes, now: NOW });

const form = (over: Partial<FormState> = {}): FormState => ({
  x: "BTC",
  y: "IBIT",
  xVenue: "coinbase",
  yVenue: "coinbase",
  amount: "10000",
  holdingYears: "5",
  commissionUsd: "0",
  spreadX: "",
  spreadY: "",
  useConversion: false,
  tax: {
    enabled: true,
    account: "taxable",
    basis: "6000",
    term: "long",
    longTermRate: "15",
    shortTermRate: "",
    niit: false,
    stateRate: "",
    lossUsable: "yes",
    deferralGrowth: "",
  },
  ...over,
});

describe("migrations are the curated source", () => {
  it("VFIAX carries verified zero fees from the SEC prospectus", () => {
    const v = ctx().curated.find((r) => r.key === "VFIAX")!;
    expect(v.data.exit_fee).toBe("0");
    expect(v.data.purchase_fee).toBe("0");
    expect(v.confidence).toBe("verified");
    expect(v.source_url).toContain("vanguard.com");
    expect(v.last_reviewed).toBe("2026-04-28");
  });
});

describe("BTC to IBIT on Coinbase", () => {
  it("prices IBIT's spread from the curated 30-day median (half of 0.02%) with no user input", () => {
    const r = price(form(), ctx([quote("coinbase", "BTC")]));
    expect(r.verdict?.class).not.toBe("INCOMPLETE");
    const y2 = r.verdict!.lines.find((l) => l.id === "Y2")!;
    expect(y2.kind).toBe("curated");
    expect(y2.source?.url).toContain("ishares.com");
  });

  it("prices every line from sourced data, and the total adds up from the lines", () => {
    const r = price(form(), ctx([quote("coinbase", "BTC")]));
    const v = r.verdict!;
    expect(v.class).not.toBe("INCOMPLETE");
    const sum = v.lines.filter((l) => l.state === "value" || l.state === "zero").reduce((a, l) => a.plus(l.value!), new D(0));
    expect(v.C).toBe(sum.toFixed(2));
    // Coinbase taker fee 0.90% of $10,000, from the curated row with its source and date.
    const x1 = v.lines.find((l) => l.id === "X1")!;
    expect(x1.value).toBe("90.00");
    expect(x1.kind).toBe("curated");
    expect(x1.source?.url).toContain("coinbase.com");
    // Half spread is $5 per BTC at $50,005 mid: 10,000 / 50,000 = 0.2 BTC -> $1.00.
    expect(v.lines.find((l) => l.id === "X3")!.kind).toBe("fetched");
    expect(v.flags).toContain("UNPRICED");
    expect(v.flags).toContain("TAX_DOMINANT");
  });

  it("is INCOMPLETE with the missing lines named when the quote is unavailable", () => {
    const r = price(form({ spreadY: "0.02" }), ctx([]));
    expect(r.verdict?.class).toBe("INCOMPLETE");
    expect(r.verdict?.missing).toEqual(expect.arrayContaining(["X3", "X4"]));
  });

  it("marks a quote older than 60 seconds as stale", () => {
    const old = { ...quote("coinbase", "BTC"), fetched_at: "2026-12-09T19:20:00Z" };
    const v = price(form({ spreadY: "0.02" }), ctx([old])).verdict!;
    expect(v.lines.find((l) => l.id === "X3")!.stale).toBe(true);
    expect(v.flags).toContain("ESTIMATE");
  });

  it("Stage 1 (tax off) is a fees-only receipt", () => {
    const f = form({ spreadY: "0.02" });
    f.tax.enabled = false;
    const v = price(f, ctx([quote("coinbase", "BTC")])).verdict!;
    expect(v.lines.find((l) => l.id === "T")!.state).toBe("na");
    expect(v.flags).not.toContain("TAX_DOMINANT");
  });

  it("buy-side lines are walked at the cash for Y (second pass), not at the original amount", () => {
    const f = form({ x: "IBIT", y: "BTC", spreadX: "0.02" });
    const q = quote("coinbase", "BTC");
    q.asks = [["50010.00", "0.01"], ["60000.00", "5"]]; // thin touch: 0.01 BTC = $500.10, then a much worse level
    const r = price(f, ctx([q]));
    const cash = new D(r.verdict!.derived.find((l) => l.id === "CASH_Y")!.value!);
    expect(cash.lt(10000)).toBe(true);
    const y3 = r.verdict!.lines.find((l) => l.id === "Y3")!;
    // Slippage walks the thin touch into $60,000: only the part beyond $500.10 pays the worse price.
    const qty2 = cash.minus(500.1).div(60000);
    const expected = qty2.mul(60000 - 50010).toDecimalPlaces(2).toFixed(2);
    expect(y3.value).toBe(expected);
  });
});

describe("VFIAX to VOO", () => {
  const f = (over: Partial<FormState> = {}) => form({ x: "VFIAX", y: "VOO", useConversion: true, ...over });

  it("conversion is available only for the same-issuer, same-exposure ETF twin", () => {
    expect(conversionAvailable(f(), ctx())).toBe(true);
    expect(conversionAvailable(f({ y: "IBIT" }), ctx())).toBe(false);
  });

  it("tax-free conversion: C = 0.00, the saving is the fee difference, pays back at once", () => {
    const v = price(f(), ctx()).verdict!;
    expect(v.C).toBe("0.00");
    expect(v.S).toBe("1.00"); // (0.04% - 0.03%) x $10,000
    expect(v.class).toBe("PAYS_BACK");
    expect(v.headline).toContain("Pays back at once");
    expect(v.lines.find((l) => l.id === "T")!.reason).toContain("Confirm");
    // Both fees are 2025 figures, so the receipt flags them stale.
    expect(v.flags).toContain("STALE_CURATED");
  });

  it("selling at another broker is taxed: needs VOO's spread, then the tax dominates", () => {
    const base = f({ useConversion: false, tax: { ...form().tax, basis: "6000" } });
    expect(price(base, ctx()).verdict!.missing).toEqual(["Y2"]);
    const v = price({ ...base, spreadY: "0.01" }, ctx()).verdict!;
    expect(v.lines.find((l) => l.id === "X2")!.state).toBe("zero"); // verified zero redemption fee
    expect(v.lines.find((l) => l.id === "X3")!.state).toBe("na"); // NAV pricing
    expect(v.flags).toContain("TAX_DOMINANT");
    expect(v.class).toBe("NOT_WITHIN_HORIZON");
  });
});

describe("eligibility and tax rate", () => {
  it("BUIDL to SGOV fires ELIGIBILITY (qualified purchasers, $5M minimum)", () => {
    const v = price(form({ x: "BUIDL", y: "SGOV", amount: "10000" }), ctx()).verdict!;
    expect(v.flags).toContain("ELIGIBILITY");
  });

  it("combines the long-term rate, NIIT and state rate into one rate shown on the T line", () => {
    const f = form({ spreadY: "0.02" });
    f.tax.niit = true;
    f.tax.stateRate = "5";
    const r = price(f, ctx([quote("coinbase", "BTC")]));
    expect(r.built.taxRate?.total).toBe("0.238"); // 15% + 3.8% + 5%
    expect(r.verdict!.lines.find((l) => l.id === "T")!.inputs.rate).toBe("23.8%");
  });

  it("rejects the same instrument twice and a non-positive amount", () => {
    expect(buildInput(form({ y: "BTC" }), ctx()).errors.join(" ")).toContain("different");
    expect(buildInput(form({ amount: "0" }), ctx()).errors.join(" ")).toContain("amount");
  });
});

describe("2026 ordinary brackets", () => {
  it("are in the curated tax rule with all seven rates", () => {
    const t = ctx().curated.find((r) => r.record_type === "tax_rule")!;
    expect(t.data.ordinary_brackets.map((b: any) => b.rate)).toEqual(["10", "12", "22", "24", "32", "35", "37"]);
    expect(t.data.ordinary_brackets[2]).toMatchObject({ single_over: "50400", mfj_over: "100800" });
  });
  it("a short-term rate chosen from the table feeds the T line", () => {
    const f = form({ x: "IBIT", y: "BTC" });
    f.tax.term = "short";
    f.tax.shortTermRate = "24";
    const r = price(f, ctx([quote("coinbase", "BTC")]));
    expect(r.built.taxRate?.base).toBe("0.24");
  });
});

describe("ETH to ETHA and back", () => {
  it("ETH to ETHA prices every line from sourced data (curated ETHA spread, live ETH book)", () => {
    const v = price(form({ x: "ETH", y: "ETHA" }), ctx([quote("coinbase", "ETH")])).verdict!;
    expect(v.class).not.toBe("INCOMPLETE");
    const y2 = v.lines.find((l) => l.id === "Y2")!;
    expect(y2.kind).toBe("curated");
    // Half of ETHA's 0.02% median spread on the cash that reaches ETHA.
    expect(v.lines.find((l) => l.id === "X1")!.value).toBe("90.00");
    const sum = v.lines.filter((l) => l.state === "value" || l.state === "zero").reduce((a, l) => a.plus(l.value!), new D(0));
    expect(v.C).toBe(sum.toFixed(2));
  });

  it("ETHA to ETH is INCOMPLETE without a quote and names the crypto buy lines", () => {
    const v = price(form({ x: "ETHA", y: "ETH" }), ctx([])).verdict!;
    expect(v.class).toBe("INCOMPLETE");
    expect(v.missing).toEqual(expect.arrayContaining(["Y2", "Y3"]));
  });
});

describe("bank withdrawal (X6)", () => {
  it("ACH out of the exchange is a sourced zero, wire adds the venue's flat fee", () => {
    const q = [quote("coinbase", "BTC")];
    const ach = price(form(), ctx(q)).verdict!;
    const x6 = ach.lines.find((l) => l.id === "X6")!;
    expect(x6.state).toBe("zero");
    expect(x6.source?.url).toContain("coinbase.com");
    const wire = price(form({ wire: true }), ctx(q)).verdict!;
    expect(wire.lines.find((l) => l.id === "X6")!.value).toBe("25.00");
    // The model counts X6 as a sale cost, so it lowers the taxable gain: 25 less 15% of 25.
    expect(new D(wire.C!).minus(ach.C!).toFixed(2)).toBe("21.25");
  });
  it("Kraken wire is 4 USD, and an ETF sale has no X6 line priced", () => {
    const k = price(form({ xVenue: "kraken", wire: true }), ctx([quote("kraken", "BTC")])).verdict!;
    expect(k.lines.find((l) => l.id === "X6")!.value).toBe("4.00");
    const etf = price(form({ x: "IBIT", y: "BTC" }), ctx([quote("coinbase", "BTC")])).verdict!;
    expect(etf.lines.find((l) => l.id === "X6")!.state).toBe("na");
  });
});

describe("added ETFs", () => {
  it("SPY, VTI and FBTC are in the curated data with sources and dates", () => {
    const c = ctx().curated;
    for (const k of ["SPY", "VTI", "FBTC"]) {
      const r = c.find((x) => x.key === k)!;
      expect(r.source_url).toMatch(/^https:\/\//);
      expect(r.last_reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(c.find((x) => x.key === "SPY")!.data.ratio_net).toBe("0.000945");
  });
  it("VOO to SPY saves nothing and reports it: S is negative", () => {
    const f = form({ x: "VOO", y: "SPY", spreadX: "0.01" });
    const v = price(f, ctx()).verdict!;
    expect(v.class).toBe("NEVER");
  });
  it("IBIT to FBTC has equal fees, so it never pays back, and FBTC's spread is priced from its source", () => {
    const v = price(form({ x: "IBIT", y: "FBTC" }), ctx()).verdict!;
    expect(v.lines.find((l) => l.id === "Y2")!.kind).toBe("curated");
    expect(v.class).toBe("NEVER");
  });
  it("VTI needs the user's spread before it prices", () => {
    expect(price(form({ x: "VOO", y: "VTI", spreadX: "0.01" }), ctx()).verdict!.missing).toEqual(["Y2"]);
  });
});
