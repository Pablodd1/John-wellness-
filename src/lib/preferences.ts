/**
 * A preference the visitor confirmed in conversation ("I prefer an evening
 * reminder"). It only changes how Keel suggests checking in — never a dose,
 * never the regimen — and the visitor can see, edit and forget it.
 */
import type { UserProfile } from '../types';

export type KeelPreference = { reminder_time: 'morning' | 'midday' | 'evening'; savedAt: string };

const keyFor = (user: UserProfile) => (user.demo ? 'keel-demo-pref:' : 'keel-pref:') + user.id;

function store(user: UserProfile): Storage | null {
  try {
    return user.demo ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function getPreference(user: UserProfile): KeelPreference | null {
  try {
    const raw = store(user)?.getItem(keyFor(user));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && ['morning', 'midday', 'evening'].includes(parsed.reminder_time) ? parsed : null;
  } catch {
    return null;
  }
}

export function savePreference(user: UserProfile, when: KeelPreference['reminder_time']): KeelPreference | null {
  const pref: KeelPreference = { reminder_time: when, savedAt: new Date().toISOString() };
  try {
    store(user)?.setItem(keyFor(user), JSON.stringify(pref));
    return pref;
  } catch {
    return null;
  }
}

export function forgetPreference(user: UserProfile): boolean {
  try {
    store(user)?.removeItem(keyFor(user));
    return true;
  } catch {
    return false;
  }
}

export const REMINDER_LABEL: Record<KeelPreference['reminder_time'], string> = { morning: 'morning', midday: 'midday', evening: 'evening' };
