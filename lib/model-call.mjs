// One chat-completion call for the serverless functions, trying the configured
// providers in the same order the coach uses. Keys never leave the server.

const PROVIDERS = [
  { name: 'deepseek', key: () => process.env.DEEPSEEK_API_KEY, model: 'deepseek-chat', url: 'https://api.deepseek.com/v1/chat/completions' },
  { name: 'grok', key: () => process.env.XAI_API_KEY || process.env.GROK_API_KEY, model: 'grok-4-fast', url: 'https://api.x.ai/v1/chat/completions' },
];

export function configuredProviders() {
  return PROVIDERS.filter((p) => (p.key() || '').trim().length > 10);
}

/**
 * @param {{ system: string, messages: {role:'user'|'assistant', content:string}[], maxTokens?: number, temperature?: number, timeoutMs?: number }} opts
 * @returns {Promise<{ text: string, provider: string } | null>} null when every provider failed or none is configured
 */
export async function chatCompletion(opts) {
  for (const provider of configuredProviders()) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 9000);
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
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const text = String(data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (text) return { text, provider: provider.model };
    } catch {
      // try the next provider
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
