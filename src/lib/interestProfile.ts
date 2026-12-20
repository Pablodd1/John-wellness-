import { useEffect, useCallback, useState } from 'react';
import { useAuth } from './auth';
import { useConsent } from './consent';
import { fetchMyActivity } from './dataService';
import { deriveInterestProfile, type InterestProfile } from './interestScore';

export { deriveInterestProfile, interestBonus } from './interestScore';
export type { CategoryInterest, InterestProfile } from './interestScore';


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
