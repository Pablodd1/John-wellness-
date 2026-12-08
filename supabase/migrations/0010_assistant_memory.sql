-- ============================================================
-- 0010_assistant_memory — the assistant's persistent memory
-- Every assistant turn (chat, voice, Quick Assist) is saved per user so
-- later conversations can answer from the member's own history, on any
-- device. /api/coach reads and writes these rows with the caller's own
-- JWT; the shared guest account never writes here.
-- Owner-only rows. Idempotent.
-- ============================================================

create table if not exists public.assistant_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  source text not null default 'chat' check (source in ('chat','voice','quick-assist')),
  created_at timestamptz not null default now()
);
create index if not exists assistant_memory_user_idx on public.assistant_memory(user_id, created_at desc);

-- insertion order: a question and its reply are saved in one write and share a timestamp
alter table public.assistant_memory add column if not exists seq bigint generated always as identity;
create index if not exists assistant_memory_user_seq_idx on public.assistant_memory(user_id, seq desc);

alter table public.assistant_memory enable row level security;

drop policy if exists "own memory all" on public.assistant_memory;
create policy "own memory all" on public.assistant_memory
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
