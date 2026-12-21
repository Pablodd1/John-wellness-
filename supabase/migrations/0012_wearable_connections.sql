-- ============================================================
-- 0012_wearable_connections — OAuth tokens for device links
-- One row per member per provider. Tokens are the member's own
-- rows (row-level security), read and written by /api/connect
-- with the member's own access token; no service key needed.
-- Providers: WHOOP (recovery/sleep) and Google Calendar
-- (read-only events). Both stay inert until the owner registers
-- the app with the provider and adds the client settings.
-- ============================================================

create table if not exists public.wearable_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('whoop', 'google_calendar')),
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  scope text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists wearable_connections_user_provider_idx
  on public.wearable_connections(user_id, provider);

alter table public.wearable_connections enable row level security;

drop policy if exists "select own connections" on public.wearable_connections;
create policy "select own connections" on public.wearable_connections
  for select using (auth.uid() = user_id);
drop policy if exists "insert own connections" on public.wearable_connections;
create policy "insert own connections" on public.wearable_connections
  for insert with check (auth.uid() = user_id);
drop policy if exists "update own connections" on public.wearable_connections;
create policy "update own connections" on public.wearable_connections
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "delete own connections" on public.wearable_connections;
create policy "delete own connections" on public.wearable_connections
  for delete using (auth.uid() = user_id);
