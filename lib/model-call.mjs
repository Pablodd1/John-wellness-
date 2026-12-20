// One chat-completion call for the serverless functions, trying the configured
// providers in order until one answers. Keys never leave the server.

const XAI_URL = 'https://api.x.ai/v1/chat/completions';
const xaiKey = () => process.env.XAI_API_KEY || process.env.GROK_API_KEY;

// Tried in order. grok-4.3 goes first with its reasoning switched off: a short
// conversational answer does not need it, and reasoning is where the wait was
// going (in the live check the reasoning model answered in 5 to 9 seconds and
// gave up at the 9-second limit four times out of seven). Only grok-4.3 accepts
// reasoning_effort "none" — on the others it is a 400. The model the coach has
// always used stays as the fallback, in case grok-4.3 is ever unavailable.
const PROVIDERS = [
  { name: 'deepseek', key: () => process.env.DEEPSEEK_API_KEY, model: 'deepseek-chat', url: 'https://api.deepseek.com/v1/chat/completions', extra: {} },
  { name: 'grok', key: xaiKey, model: 'grok-4.3', url: XAI_URL, extra: { reasoning_effort: 'none' }, attemptMs: 6000 },
  { name: 'grok', key: xaiKey, model: 'grok-4-fast', url: XAI_URL, extra: {} },
];

/** The entries with a key configured (the two Grok entries share one key). */
export function configuredProviders() {
  return PROVIDERS.filter((p) => (p.key() || '').trim().length > 10);
}

/**
 * @param {{ system: string, messages: {role:'user'|'assistant', content:string}[], maxTokens?: number, temperature?: number, timeoutMs?: number }} opts
 *   timeoutMs is the budget for the whole call, not for each attempt.
 * @returns {Promise<{ text: string, provider: string } | null>} null when every provider failed or none is configured
 */
export async function chatCompletion(opts) {
  const budget = opts.timeoutMs ?? 9000;
  const deadline = Date.now() + budget;
  for (const provider of configuredProviders()) {
    // an earlier attempt that hangs must leave the fallback its share of the time: at most two thirds of the budget
    const attempt = Math.min(deadline - Date.now(), provider.attemptMs ?? budget, Math.floor((budget * 2) / 3));
    if (attempt <= 0) break;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), attempt);
    try {
      const res = await fetch(provider.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${provider.key().trim()}`, 'Content-Type': 'application/json' },
        signal: ctl.signal,
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: 'system', content: opts.system }, ...opts.messages],
          temperature: opts.temperature ?? 0.4,
          max_tokens: opts.maxTokens ?? 320,
          ...provider.extra,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const text = String(data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      // report the model the service says answered (an alias may resolve to another version), never anything else it sends back
      const served = typeof data?.model === 'string' && /^[A-Za-z0-9._-]{1,60}$/.test(data.model) ? data.model : provider.model;
      if (text) return { text, provider: served };
    } catch {
      // try the next provider
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
