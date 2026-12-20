import { useEffect, useCallback, useState } from 'react';
import { useAuth } from './auth';
import { useConsent } from './consent';
import { fetchMyActivity, ActivityRow } from './dataService';

/**
 * The interest profile behind the explainable behavioral bonus in matchScore.
 *
 * Derived from the member's OWN consented events — never from other members,
 * never from anyone without Product Analytics on — with exponential decay so
 * stale interests fade. There is no model here: every point is a product the
 * member opened, added to the cart, or ordered, and the reason string printed
 * next to a match score names those exact actions.
 */

const WEIGHTS: Record<string, number> = { product_view: 1, add_to_cart: 3, order_placed: 5 };
const HALF_LIFE_DAYS = 10; // a two-week-old view counts about half a fresh one
const MIN_SCORE = 1; // below this the signal is too thin to act on
const MAX_BONUS = 8; // stays below every declared-profile rule (persona is +18)

export type CategoryInterest = {
  category: string;
  score: number;
  views: number;
  carts: number;
  orders: number;
};

export type InterestProfile = {
  categories: CategoryInterest[];
  events: number;
};

export function deriveInterestProfile(rows: ActivityRow[], categoryOf: (productId: string) => string | null): InterestProfile {
  const now = Date.now();
  const byCategory = new Map<string, CategoryInterest>();
  let events = 0;
  for (const row of rows) {
    const weight = WEIGHTS[row.event_name];
    if (!weight) continue;
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const ids =
      row.event_name === 'product_view'
        ? [String(meta.productId ?? '')]
        : Array.isArray(meta.products)
          ? (meta.products as unknown[]).map(String)
          : Array.isArray(meta.productIds)
            ? (meta.productIds as unknown[]).map(String)
            : [];
    const ageDays = (now - new Date(row.created_at).getTime()) / 86400000;
    const decayed = weight * Math.pow(0.5, Math.max(0, ageDays) / HALF_LIFE_DAYS);
    let counted = false;
    for (const id of ids) {
      const category = categoryOf(id);
      if (!category) continue;
      counted = true;
      const v = byCategory.get(category) ?? { category, score: 0, views: 0, carts: 0, orders: 0 };
      v.score += decayed;
      if (row.event_name === 'product_view') v.views += 1;
      else if (row.event_name === 'add_to_cart') v.carts += 1;
      else v.orders += 1;
      byCategory.set(category, v);
    }
    if (counted) events += 1;
  }
  const categories = Array.from(byCategory.values())
    .map((v) => ({ ...v, score: Math.round(v.score * 10) / 10 }))
    .sort((a, b) => b.score - a.score);
  return { categories, events };
}

/** The explainable bonus and its reason for one product, or null when there is no signal worth acting on. */
export function interestBonus(profile: InterestProfile | null, category: string): { bonus: number; reason: string } | null {
  if (!profile) return null;
  const v = profile.categories.find((c) => c.category === category);
  if (!v || v.score < MIN_SCORE) return null;
  const bonus = Math.min(MAX_BONUS, Math.max(2, Math.round(v.score * 2)));
  const bits: string[] = [];
  if (v.views) bits.push(`${v.views} view${v.views === 1 ? '' : 's'}`);
  if (v.carts) bits.push(`${v.carts} cart add${v.carts === 1 ? '' : 's'}`);
  if (v.orders) bits.push(`${v.orders} order${v.orders === 1 ? '' : 's'}`);
  return { bonus, reason: `You keep looking at ${category.toLowerCase()} (${bits.join(', ')}) +${bonus}` };
}

/**
 * Live interest profile for the signed-in member. Null unless Product Analytics
 * consent is granted — without it, match scores get no behavioral input at all.
 */
export function useInterestProfile(catalog: { id: string; category: string }[], demoId: string): { profile: InterestProfile | null; refresh: () => void } {
  const { user } = useAuth();
  const { isGranted } = useConsent();
  const granted = isGranted('behavioral_analytics');
  const [profile, setProfile] = useState<InterestProfile | null>(null);

  const load = useCallback(async () => {
    if (!granted) {
      setProfile(null);
      return;
    }
    const byId = new Map(catalog.map((p) => [p.id, p.category]));
    const rows = await fetchMyActivity(user?.id ?? demoId);
    setProfile(deriveInterestProfile(rows, (id) => byId.get(id) ?? (id.startsWith('keel-') ? byId.get(id.split('-').slice(2).join('-')) : null) ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granted, user?.id, demoId, catalog]);

  useEffect(() => {
    void load();
    const update = () => { void load(); };
    window.addEventListener('keel-activity', update);
    return () => window.removeEventListener('keel-activity', update);
  }, [load]);

  return { profile: granted ? profile : null, refresh: () => { void load(); } };
}
