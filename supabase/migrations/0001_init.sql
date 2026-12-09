-- True-Cost Switcher: two tables, read-only for the public (Spec v2, section 10).
-- Curated data is slow and hand-reviewed. Live data is fast and carries source and fetch time.
-- The interface never mixes them. Nothing personal is stored here.

create table if not exists public.curated_records (
  id            bigint generated always as identity primary key,
  record_type   text not null check (record_type in ('instrument', 'venue_fee', 'tax_rule')),
  key           text not null,
  data          jsonb not null,
  source_url    text not null,
  retrieved_at  timestamptz not null,
  last_reviewed date not null,
  confidence    text not null check (confidence in ('verified', 'secondary', 'unconfirmed')),
  notes         text,
  unique (record_type, key)
);

create table if not exists public.live_quotes (
  id          bigint generated always as identity primary key,
  venue       text not null check (venue in ('coinbase', 'kraken', 'binanceus')),
  pair        text not null,
  best_bid    numeric not null,
  best_ask    numeric not null,
  bids        jsonb not null,  -- [[price, size], ...] best first, up to 50 levels
  asks        jsonb not null,
  source_url  text not null,
  fetched_at  timestamptz not null default now(),
  unique (venue, pair)
);

alter table public.curated_records enable row level security;
alter table public.live_quotes enable row level security;

-- Anonymous reads only. Writes come from Edge Functions (service role) and the curation process.
drop policy if exists "public read curated" on public.curated_records;
create policy "public read curated" on public.curated_records for select to anon, authenticated using (true);

drop policy if exists "public read live" on public.live_quotes;
create policy "public read live" on public.live_quotes for select to anon, authenticated using (true);

revoke insert, update, delete on public.curated_records from anon, authenticated;
revoke insert, update, delete on public.live_quotes from anon, authenticated;
