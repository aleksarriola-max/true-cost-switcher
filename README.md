# True-Cost Switcher

Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.

Prices the real cost of switching between two holdings (crypto, tokenized fund, ETF, mutual fund) and returns a rule-based payback verdict. It never says what to buy or sell.

## Status

Phases 1 (verdict engine), 2 (repo and data layer) and 3 (switcher form, receipt, share link) are complete; Phase 4 (polish) is in progress. Live: https://true-cost-switcher.aleksarriola.workers.dev. Spec: True-Cost Switcher Spec v2.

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
