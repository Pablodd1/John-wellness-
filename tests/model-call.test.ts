import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatCompletion } from '../lib/model-call.mjs';

type Sent = { url: string; body: Record<string, unknown> };
type Handler = (init: RequestInit) => Response | Promise<Response>;

/** Replaces fetch with one answer per model name (by the "model" field of the request) and records every request. */
function stub(handlers: Record<string, Handler>) {
  const sent: Sent[] = [];
  const realFetch = globalThis.fetch;
  const saved = { XAI_API_KEY: process.env.XAI_API_KEY, DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY };
  delete process.env.DEEPSEEK_API_KEY;                       // production answers with the Grok key only
  process.env.XAI_API_KEY = 'xai-' + 'k'.repeat(30);
  globalThis.fetch = (async (url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push({ url: String(url), body });
    return (handlers[String(body.model)] ?? (() => new Response('no stub', { status: 500 })))(init);
  }) as typeof fetch;
  const restore = () => {
    globalThis.fetch = realFetch;
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  };
  return { sent, restore };
}

const answer = (text: string, model?: string) => () => new Response(JSON.stringify({ model, choices: [{ message: { content: text } }] }), { status: 200 });
/** never answers unless the request is aborted */
const hang: Handler = (init) => new Promise((_resolve, reject) => { init.signal?.addEventListener('abort', () => reject(new Error('aborted'))); });
const ASK = { system: 'S', messages: [{ role: 'user' as const, content: 'Q' }] };

test('model-call — asks grok-4.3 first, with its reasoning switched off, and reports the model that answered', async () => {
  const s = stub({ 'grok-4.3': answer('Short answer.', 'grok-4.3-2026-01-01') });
  try {
    const out = await chatCompletion({ ...ASK, maxTokens: 180, temperature: 0.5 });
    assert.deepEqual(out, { text: 'Short answer.', provider: 'grok-4.3-2026-01-01' });
    assert.equal(s.sent.length, 1, 'no second request once an answer arrived');
    assert.equal(s.sent[0].url, 'https://api.x.ai/v1/chat/completions');
    assert.equal(s.sent[0].body.model, 'grok-4.3');
    assert.equal(s.sent[0].body.reasoning_effort, 'none');
    assert.equal(s.sent[0].body.max_tokens, 180);
    assert.equal(s.sent[0].body.temperature, 0.5);
  } finally { s.restore(); }
});

test('model-call — when grok-4.3 is refused, the previous model answers and is never sent the effort parameter', async () => {
  const s = stub({ 'grok-4.3': () => new Response('{"error":"model not found"}', { status: 404 }), 'grok-4-fast': answer('Fallback answer.') });
  try {
    const out = await chatCompletion(ASK);
    assert.deepEqual(out, { text: 'Fallback answer.', provider: 'grok-4-fast' }, 'without a model field the requested name is reported');
    assert.deepEqual(s.sent.map((c) => c.body.model), ['grok-4.3', 'grok-4-fast']);
    assert.equal('reasoning_effort' in s.sent[1].body, false, 'the fallback model rejects that parameter');
  } finally { s.restore(); }
});

test('model-call — a first attempt that hangs cannot use up the fallback’s share of the time', async () => {
  const s = stub({ 'grok-4.3': hang, 'grok-4-fast': answer('In time.') });
  try {
    const started = Date.now();
    const out = await chatCompletion({ ...ASK, timeoutMs: 600 });
    const ms = Date.now() - started;
    assert.deepEqual(out, { text: 'In time.', provider: 'grok-4-fast' });
    assert.equal(s.sent.length, 2, 'the fallback was still tried');
    assert.ok(ms >= 380 && ms < 1500, `the fallback answered after ${ms} ms (first attempt capped at two thirds of a 600 ms budget)`);
  } finally { s.restore(); }
});

test('model-call — when every provider hangs, the call gives up at the budget and says so (null)', async () => {
  const s = stub({ 'grok-4.3': hang, 'grok-4-fast': hang });
  try {
    const started = Date.now();
    const out = await chatCompletion({ ...ASK, timeoutMs: 450 });
    const ms = Date.now() - started;
    assert.equal(out, null);
    assert.equal(s.sent.length, 2);
    assert.ok(ms >= 430 && ms < 1500, `gave up after ${ms} ms (budget 450)`);
  } finally { s.restore(); }
});
