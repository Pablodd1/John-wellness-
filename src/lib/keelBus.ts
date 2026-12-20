/**
 * A tiny registry so any surface can hand a question to the one Keel brain,
 * even when the chat panel is closed (the brain is mounted in the app shell).
 */
type Ask = (text: string, source: 'text' | 'voice' | 'quick-assist') => Promise<string | null>;

let current: Ask | null = null;

export function registerAsk(ask: Ask | null) {
  current = ask;
}

/** Resolve the reply text, or null when no brain is mounted or the turn was superseded. */
export function askKeel(text: string, source: 'text' | 'voice' | 'quick-assist' = 'quick-assist'): Promise<string | null> {
  return current ? current(text, source) : Promise.resolve(null);
}
