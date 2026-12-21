-- ============================================================
-- 0014_deletion_requests — a member's "delete my data" request
-- The request used to live only in the browser that made it, so
-- it never reached the owner. One row per member (a repeat updates
-- the time), written and readable by the member alone; the owner
-- erases the account within 30 days of seeing it. Deleting the
-- auth user removes this row with it.
-- ============================================================

create table if not exists public.deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  requested_at timestamptz not null default now()
);

alter table public.deletion_requests enable row level security;

drop policy if exists "select own deletion request" on public.deletion_requests;
create policy "select own deletion request"
  on public.deletion_requests for select using (auth.uid() = user_id);
drop policy if exists "insert own deletion request" on public.deletion_requests;
create policy "insert own deletion request"
  on public.deletion_requests for insert with check (auth.uid() = user_id);
drop policy if exists "update own deletion request" on public.deletion_requests;
create policy "update own deletion request"
  on public.deletion_requests for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
