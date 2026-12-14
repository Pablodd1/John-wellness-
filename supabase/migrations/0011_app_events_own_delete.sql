-- ============================================================
-- 0011_app_events_own_delete — a member can erase their own activity
--
-- The recommendation loop reads a member's product views, cart adds and
-- orders (with their consent) to tune what gets highlighted for them.
-- Privacy & Consent exposes "Reset my activity signals", which erases
-- exactly those rows. Until now app_events had insert + select policies
-- only; this adds the erasure right for the owner of the rows.
-- ============================================================

drop policy if exists "own activity can be erased" on public.app_events;
create policy "own activity can be erased"
  on public.app_events for delete using (auth.uid() = user_id);
