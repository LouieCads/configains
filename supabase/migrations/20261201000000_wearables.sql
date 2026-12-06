-- Wearable devices: which fitness platform a client has connected, what they agreed to share, and the
-- daily figures it reports.
--
-- Every provider is reduced to the same four daily figures (steps, sleep time, sleep score, average
-- heart rate), so adding a provider is a code change, not a schema change. Unlike the hand-logged
-- step and cardio tables, these rows are upserted: a device re-reports recent days as late data
-- arrives, and the newest report is the right one.
--
-- Provider credentials (OAuth tokens) are deliberately NOT stored here. When a provider that needs
-- them is added, keep them in a separate table with row-level security on and no policy for
-- `authenticated`, read only through the service-role client.

create table public.wearable_connections (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_profiles(id) on delete cascade,
  -- The provider's id in the app's registry. Not a fixed list here, so a new provider needs no migration.
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,39}$'),
  status text not null default 'connected' check (status in ('connected', 'error')),
  -- What the client agreed to share. A metric left out is not synced.
  permissions text[] not null default '{steps,sleep,heart_rate}'
    check (permissions <@ array['steps', 'sleep', 'heart_rate']),
  connected_at timestamptz not null default now(),
  -- The last successful sync, and the last try (which may have failed). Retries are paced from the try.
  last_synced_at timestamptz,
  last_attempt_at timestamptz,
  last_error text check (char_length(last_error) <= 300),
  unique (client_id, provider)
);

-- One row per client, provider and date. A figure is null when it is not available, never 0.
create table public.wearable_daily_metrics (
  client_id uuid not null references public.client_profiles(id) on delete cascade,
  source text not null check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  recorded_on date not null check (recorded_on <= current_date + 1),
  steps integer check (steps between 0 and 200000),
  sleep_minutes integer check (sleep_minutes between 1 and 1440),
  sleep_score integer check (sleep_score between 0 and 100),
  avg_heart_rate integer check (avg_heart_rate between 30 and 250),
  synced_at timestamptz not null default now(),
  primary key (client_id, source, recorded_on),
  check (steps is not null or sleep_minutes is not null or sleep_score is not null or avg_heart_rate is not null)
);
create index wearable_daily_metrics_client_idx
  on public.wearable_daily_metrics (client_id, recorded_on desc);

alter table public.wearable_connections enable row level security;
alter table public.wearable_daily_metrics enable row level security;
revoke all on public.wearable_connections, public.wearable_daily_metrics from anon;

-- A client manages only their own connections and data, including removing it.
create policy "clients read own wearable connections" on public.wearable_connections
  for select to authenticated using (client_id = auth.uid());
create policy "clients add own wearable connections" on public.wearable_connections
  for insert to authenticated with check (client_id = auth.uid());
create policy "clients update own wearable connections" on public.wearable_connections
  for update to authenticated using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "clients remove own wearable connections" on public.wearable_connections
  for delete to authenticated using (client_id = auth.uid());

create policy "clients read own wearable data" on public.wearable_daily_metrics
  for select to authenticated using (client_id = auth.uid());
create policy "clients add own wearable data" on public.wearable_daily_metrics
  for insert to authenticated with check (client_id = auth.uid());
create policy "clients update own wearable data" on public.wearable_daily_metrics
  for update to authenticated using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "clients remove own wearable data" on public.wearable_daily_metrics
  for delete to authenticated using (client_id = auth.uid());

-- The coach can read a client's data (the client is told so where they connect a device) but not change it.
create policy "admins read wearable connections" on public.wearable_connections
  for select to authenticated using (public.is_admin());
create policy "admins read wearable data" on public.wearable_daily_metrics
  for select to authenticated using (public.is_admin());
