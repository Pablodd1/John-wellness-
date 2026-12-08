import { useAuth } from './auth';
import { isWithdrawn, useConsent } from './consent';
import { authFetch } from './dataService';

/**
 * The assistant's persistent memory (served by /api/coach: GET = count, DELETE = forget).
 *
 * Every question and reply — chat, voice and Quick Assist — is saved to the member's
 * own rows in Supabase, so later conversations can answer from their history on any
 * device. It is on for every signed-in member unless they withdrew AI consent on this
 * device: the assistant then neither reads nor saves here. The server decides the same
 * rules again on every request (and keeps the env-configured guest address), so this
 * module is the early answer for the interface, not the authority.
 */

// Accounts that many visitors share (the one-click demo sign-in). They never have memory:
// one visitor would otherwise be answered from another visitor's questions.
const SHARED_ACCOUNTS = ['demo@quasarkeel.com'];

export function isSharedAccount(email?: string | null): boolean {
  return SHARED_ACCOUNTS.includes(String(email || '').trim().toLowerCase());
}

export type MemoryStatus = 'on' | 'paused' | 'shared-account' | 'signed-out';

export function memoryStatus(input: { signedIn: boolean; email?: string | null; aiWithdrawn: boolean }): MemoryStatus {
  if (!input.signedIn) return 'signed-out';
  if (isSharedAccount(input.email)) return 'shared-account';
  return input.aiWithdrawn ? 'paused' : 'on';
}

export const MEMORY_STATUS_TEXT: Record<MemoryStatus, string> = {
  on: 'On — the assistant remembers your conversations next visit.',
  paused: 'Paused — AI consent is withdrawn on this device, so nothing more is read or saved.',
  'shared-account': 'Off — the shared demo account keeps no memory between visitors.',
  'signed-out': 'Off — sign in and the assistant will remember you.',
};

/** Whether the assistant may remember this member right now, and whether AI consent was withdrawn. */
export function useCoachMemory(): { status: MemoryStatus; enabled: boolean; aiWithdrawn: boolean } {
  const { user } = useAuth();
  const { state } = useConsent();
  const aiWithdrawn = isWithdrawn(state.records.ai_processing);
  const status = memoryStatus({ signedIn: Boolean(user), email: user?.email, aiWithdrawn });
  return { status, enabled: status === 'on', aiWithdrawn };
}

/** Saved messages (questions and replies). null when the count could not be read. */
export async function fetchMemoryCount(): Promise<number | null> {
  try {
    const res = await authFetch('/api/coach');
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.messages === 'number' ? data.messages : null;
  } catch {
    return null;
  }
}

/** Erase every saved conversation of the signed-in member. Returns how many messages were erased. */
export async function forgetConversations(): Promise<number | null> {
  try {
    const res = await authFetch('/api/coach', { method: 'DELETE' });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.forgotten === 'number' ? data.forgotten : null;
  } catch {
    return null;
  }
}
