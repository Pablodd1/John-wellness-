-- ============================================================
-- 0013_user_regimens_custom — packs built by Keel
-- A sample pack drafted from the profile has no catalog id, so the
-- row carries its own name and price. Still owner-only (RLS from
-- 0001), still simulated purchases only.
-- ============================================================
alter table public.user_regimens add column if not exists custom_price numeric(10,2);
