# True-Cost Switcher

Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.

Prices the real cost of switching between two holdings (crypto, tokenized fund, ETF, mutual fund) and returns a rule-based payback verdict. It never says what to buy or sell.

## Status

Phase 1 (verdict engine) is complete. Phase 2 (repo and data layer) is drafted and needs a Supabase project to finish. Spec: True-Cost Switcher Spec v2.

- `src/engine`: pure TypeScript, decimal math, no floats. Inputs in, verdict object and receipt lines out.
- `test`: test vectors 1 to 10 from the spec (to the cent) and invariants 1 to 5 as property tests.

```
npm install
npm test
```

## Model

C = C_exit + C_entry + T, S = (f_X - f_Y) x V_Y, payback t* = C / S, N(H) = S x H - C.
Classes: PAYS_BACK, NOT_WITHIN_HORIZON, NEVER, DEPENDS, INCOMPLETE. Flags never change the class.

## Data layer (Phase 2)

- `supabase/migrations/0001_init.sql`: two tables, `curated_records` (slow, hand-reviewed) and `live_quotes` (fast, with source and fetch time). Row-level security allows anonymous reads only.
- `supabase/seed.sql`: curated rows from the approved Phase 0 tables. Each has a source URL, a review date and a confidence level. BUIDL and the Coinbase fee tier are marked `unconfirmed`.
- `supabase/functions/quotes`: Edge Function that fetches public order books (Coinbase, Kraken, Binance.US), caches them for 60 seconds, rate-limits per IP, and falls back to the last good snapshot with a stale flag. No exchange key is used. The service-role key is read only from the function's environment.
- `src/engine/book.ts`: the browser walks the book at the user's size. The amount never reaches a server.
- `scripts/check-no-keys.mjs`: runs before every build and fails it if a service-role key or secret appears in client code.
- `.github/workflows/keepalive.yml`: twice a week, reads the curated table and refreshes `public/snapshot.json`, which keeps the free-tier project awake and gives the app a fallback if it pauses.

Setup: create a Supabase project, run the migration then the seed, deploy the function, copy `.env.example` to `.env.local`, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository secrets.
