# True-Cost Switcher

Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.

Prices the real cost of switching between two holdings (crypto, tokenized fund, ETF, mutual fund) and returns a rule-based payback verdict. It never says what to buy or sell.

## Status

Phases 1 to 4 are built (engine, data layer, switcher and receipt, polish), plus saved switches (v1.1). The one Phase 4 criterion that needs a person, a stranger pricing a switch in under a minute from a link, has not been run yet. Live: https://true-cost-switcher.aleksarriola.workers.dev. Spec: True-Cost Switcher Spec v2.

- `src/engine`: pure TypeScript, decimal math, no floats. Inputs in, verdict object and receipt lines out.
- `test`: test vectors 1 to 10 from the spec (to the cent) and invariants 1 to 5 as property tests.

```
npm install
npm test
```

## Model

C = C_exit + C_entry + T, S = (f_X - f_Y) x V_Y, payback t* = C / S, N(H) = S x H - C.
Classes: PAYS_BACK, NOT_WITHIN_HORIZON, NEVER, DEPENDS, INCOMPLETE. Flags never change the class.

## Data layer (Phase 2, Cloudflare)

One Cloudflare Worker serves the built app (static assets) and a read-only API, backed by D1.

- `cloudflare/migrations/0001_init.sql`: two tables, `curated_records` (slow, hand-reviewed) and `live_quotes` (fast, with source and fetch time).
- `cloudflare/migrations/0002_curated_seed.sql`: curated rows (idempotent upserts) from the approved Phase 0 tables. Each has a source URL, a review date and a confidence level. BUIDL and the Coinbase fee tier are marked `unconfirmed`.
- `worker/src/index.ts`: `GET /api/curated` and `GET /api/quotes`. GET only, so the public is read-only. Quotes come from the public Coinbase, Kraken and Binance.US order books (no key), are cached 60 seconds, rate-limited per IP, and fall back to the last good snapshot with a stale flag, or an unknown line. No secret is read by the Worker.
- `src/engine/book.ts`: the browser walks the book at the user's size. The amount never reaches a server.
- `scripts/check-no-keys.mjs`: runs before every build and fails it if a secret appears in client code.

Run locally:

```
npm install
npx wrangler d1 migrations apply DB --local
npm run build && npx wrangler dev --local
```

Deploy: connect the repo in the Cloudflare dashboard (Workers Builds) with build command `npm run build` and deploy command `npx wrangler deploy && npx wrangler d1 migrations apply DB --remote`. The first deploy creates the D1 database; the migrations then create the tables and load the curated rows. Re-running is safe. To refresh curated data, edit the seed migration (or add a new one) and push.

## Using it (Phase 3)

Pick two holdings, an amount and a holding period. Every receipt line shows its formula, source and date; a missing source is shown as unknown and the result is Incomplete, never a guess. Tax is optional (Stage 2). Order books are read live from Coinbase, Kraken or Binance.US and walked at your size in the browser, so the amount never reaches a server. Share links keep your inputs in the URL fragment.

Known gaps: Coinbase fee tier unconfirmed; VFIAX/VOO expense ratios are from April 2025 (flagged stale); IBIT spread and short-term tax brackets are not built in (enter your own); transfer and withdrawal fees are not priced.

## Saved switches (v1.1)

"Save this switch" keeps the inputs and the result at that time in this browser's local storage (up to 20). Nothing is sent to a server. Loading a saved switch recalculates it with today's data.

## Verdict rules

Let C be the cost to switch, S the yearly saving from the lower holding cost, and H the planned holding time in years. N = S x H - C is the net result over the plan.

- PAYS BACK: N is above zero.
- NOT WITHIN YOUR PLAN: S is above zero and C is above zero, but N is not above zero. It pays back, just later than planned. The receipt shows the payback time.
- NEVER PAYS BACK: S is zero or negative, or C is zero or negative with no saving.
- DEPENDS: an unknown cost basis or an unsure loss gives a range, and the two ends fall in different classes.
- INCOMPLETE: a required line is unknown and has no range. No payback is shown until it is filled in.

Flags never change the class. They warn: TAX_DOMINANT (tax is over half of C), SIZE (order above 1% of daily volume), ESTIMATE, STALE_CURATED (a reference figure not reviewed in 35 days), WAIVER_ENDS, WASH_SALE_RISK, LOSS_USABILITY_ASSUMED, DEFERRAL_FLIPS, ELIGIBILITY, UNPRICED.

Every receipt line carries its formula, its source and its date. A missing source is an unknown line, never a guess. Each result lists the rules that fired.

## Sources

Fees, spreads, expense ratios and tax rules live in `cloudflare/migrations` with a source URL and date on every row (IRS Rev. Proc. 2025-32, issuer fact sheets and fee pages, venue fee pages). Live spreads and slippage come from the public Coinbase, Kraken and Binance.US order books at the moment you look.

## What it is not

It is not advice, and it does not claim to be the only calculator of its kind. Existing tools cover parts of this, for example FINRA's Fund Analyzer for fund fees. This one puts fees, spreads, slippage and an estimate of tax for a specific switch on one receipt.

Not priced: transfer into the new holding, brokerage transfer fees, your bank's own fees, time out of the market, custody risk, ETF premium or discount, tracking difference, future fee changes.
