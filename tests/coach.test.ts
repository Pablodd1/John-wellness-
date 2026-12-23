import { test } from 'node:test';
import assert from 'node:assert/strict';
import coach from '../api/coach.js';

// The coach a signed-in member talks to. The network is replaced: the member's identity check,
// the database and the model answer from this file.

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'john@example.com' };
// shaped like a sign-in token: the route names the account from it, and the identity check decides
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const AT = `Bearer ${b64({ alg: 'none' })}.${b64({ sub: USER.id })}.signature`;

type Call = { model: string; messages: { role: string; content: string }[]; max_tokens?: number; temperature?: number };
type Res = { code: number; body: unknown };
/** The instruction the model was given (the first message of every call). */
const systemOf = (call: Call) => call.messages[0].content;

function mockRes(): { res: Record<string, unknown>; out: Res } {
  const out: Res = { code: 0, body: null };
  const res: Record<string, unknown> = {
    status: (code: number) => { out.code = code; return res; },
    json: (body: unknown) => { out.body = body; return res; },
  };
  return { res, out };
}

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stubWorld(opts: { reply?: string | ((call: Call) => string | null); memory?: { role: string; content: string }[]; gemini?: boolean } = {}) {
  const realFetch = globalThis.fetch;
  const saved = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY, xai: process.env.XAI_API_KEY, grok: process.env.GROK_API_KEY, ds: process.env.DEEPSEEK_API_KEY, gm: process.env.GEMINI_API_KEY };
  process.env.SUPABASE_URL = 'https://db.example';
  process.env.SUPABASE_ANON_KEY = 'anon-key-test';
  process.env.XAI_API_KEY = 'xai-key-1234567890';
  delete process.env.GROK_API_KEY; delete process.env.DEEPSEEK_API_KEY;
  if (opts.gemini) process.env.GEMINI_API_KEY = 'gem-key-1234567890'; else delete process.env.GEMINI_API_KEY;
  const calls: { url: string; init?: RequestInit }[] = [];
  const modelCalls: Call[] = [];
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (/db[.]example[/]auth[/]v1[/]user/.test(u)) {
      // the identity check honours the token it is given, as Supabase does
      return (init?.headers as Record<string, string> | undefined)?.Authorization === AT ? json(USER, 200) : json({ message: 'invalid token' }, 401);
    }
    if (/rest\/v1\/assistant_memory/.test(u)) {
      if (init?.method === 'POST') return json([], 201);
      // the route asks for the newest turns first (order=seq.desc), so that is what the database returns
      return json((opts.memory ?? []).slice().reverse().map((m) => ({ ...m, created_at: '2026-12-21T10:00:00.000Z' })), 200);
    }
    if (/api[.]x[.]ai[/]v1[/]chat[/]completions/.test(u)) {
      const call = JSON.parse(String(init?.body)) as Call;
      modelCalls.push(call);
      const text = typeof opts.reply === 'function' ? opts.reply(call) : opts.reply;
      if (text === null || text === undefined) return json({ error: { message: 'upstream' } }, 500);
      return json({ choices: [{ message: { content: text } }], model: 'grok-4.3' }, 200);
    }
    if (/generativelanguage[.]googleapis[.]com/.test(u)) return json({ candidates: [{ content: { parts: [{ text: 'Gemini says: keep the week steady.' }] } }] }, 200);
    return new Response('no stub', { status: 500 });
  }) as typeof fetch;
  return {
    calls, modelCalls,
    restore: () => {
      globalThis.fetch = realFetch;
      for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
    },
  };
}

async function ask(body: Record<string, unknown>, auth = AT): Promise<Res> {
  const { res, out } = mockRes();
  await coach({ method: 'POST', headers: { authorization: auth, host: 'john-wellness.vercel.app', 'content-type': 'application/json' }, body, query: {} } as never, res as never);
  return out;
}

test('coach — only a signed-in member is answered', async () => {
  const w = stubWorld({ reply: 'Hello.' });
  try {
    assert.equal((await ask({ message: 'hi' }, '')).code, 401, 'no token');
    assert.equal((await ask({ message: 'hi' }, 'Bearer forged')).code, 401, 'a token the identity check refuses');
    assert.equal((await ask({ message: '' })).code, 400, 'an empty message');
    assert.equal((await ask({ message: 'x'.repeat(2001) })).code, 400, 'an oversized message');
  } finally { w.restore(); }
});

test('coach — a typed question goes to the fast model with the member’s facts and the approved wording', async () => {
  const w = stubWorld({ reply: 'Your AM pack lists creatine, and your sport is on file as 400 m sprint.' });
  try {
    const out = await ask({
      message: 'What should I focus on this month?', memory: false, source: 'chat',
      context: { profileSummary: 'Member-provided information only.', goals: ['Sleep Optimization'], profileDetails: { sport: '400 m sprint — targeting the world record (43.03)', biomarkers: '' } },
    });
    assert.equal(out.code, 200);
    assert.match((out.body as { reply: string }).reply, /400 m sprint/);
    assert.equal(w.modelCalls.length, 1);
    const call = w.modelCalls[0];
    assert.equal(call.model, 'grok-4.3', 'the fast model is tried first');
    assert.match(systemOf(call), /licensed clinician or pharmacist/);
    assert.doesNotMatch(systemOf(call), /doctor|physician/i, 'the wording the owner ruled out never reaches the model');
    assert.match(systemOf(call), /Never state an amount of any supplement/);
    assert.match(systemOf(call), /never connect it to a reading or a lab value/);
    assert.ok(systemOf(call).includes('400 m sprint'), 'the member’s own facts are in the prompt');
    assert.ok(systemOf(call).includes('Sleep Optimization'));
    assert.doesNotMatch(systemOf(call), /read aloud/, 'a typed answer is not given the spoken-style instruction');
    assert.deepEqual(call.messages.map((m) => m.role), ['system', 'user'], 'no memory was requested, so no history is sent');
    assert.ok(w.calls.some((c) => /x[.]ai/.test(c.url) && String(c.init?.headers && (c.init.headers as Record<string, string>).Authorization) === 'Bearer xai-key-1234567890'), 'the key is used server-side');
    assert.ok(!JSON.stringify(out.body).includes('xai-key'), 'and never leaves the server');
  } finally { w.restore(); }
});

test('coach — the model is told to answer the question first, use readings as evidence and never repeat the app\'s intake question', async () => {
  // measured live: asked a sprint question with readings on file, ten of ten answers opened by reciting the numbers, four never addressed sprinting
  const w = stubWorld({ reply: 'Recovery first: keep the week light and the track work short, because your readiness is 44 %.' });
  try {
    const out = await ask({
      message: 'What should my training focus be this month as a 400 m sprinter?', memory: false, source: 'chat',
      context: {
        goals: ['Sleep Optimization'],
        readings: { source: 'WHOOP', at: '2026-12-21T12:00:00.000Z', sleep_hours: 7.6, hrv_ms: 32, resting_hr: 64, readiness: 44 },
        profileDetails: { sport: '400 m sprint — targeting the world record (43.03)', biomarkers: '', missing: 'Would you like to add any current medications before reviewing supplements?' },
      },
    });
    assert.equal(out.code, 200);
    const system = systemOf(w.modelCalls[0]);
    assert.match(system, /Answer the member's actual question first and directly/);
    assert.match(system, /Readings and lab values are evidence, not the opening line/);
    assert.match(system, /never quote a number as a summary of the profile/);
    assert.match(system, /never repeat the app's own intake question/);
    assert.match(system, /readiness in percent\) — evidence for a question about sleep, recovery, readiness or response to training, not a summary to open with/);
    assert.match(system, /Intake question the app asks the member itself[\s\S]*never repeat it/);
    assert.ok(system.includes('"sport":"400 m sprint — targeting the world record (43.03)"'), 'the rest of the profile details still reach the model');
    assert.doesNotMatch(system, /"missing":/, 'the intake question is not handed over as an ordinary profile field');
  } finally { w.restore(); }
});

test('coach — the store list is attached only to a question about supplements, the regimen or shopping, and the subject is restated last', async () => {
  // measured live with the store list attached to every question: half the sprint answers opened with the numbers again
  const w = stubWorld({ reply: 'Speed endurance first; your readiness of 44 % says keep the hard days few.' });
  try {
    const topProducts = [{ name: 'Whey Protein Isolate (Grass-Fed)', category: 'Nutrition', price: 45 }, { name: 'Creatine Monohydrate (Creapure®)', category: 'Nutrition', price: 28 }];
    const asked = async (message: string) => {
      const out = await ask({ message, memory: false, source: 'chat', context: { topProducts, profileDetails: { sport: '400 m sprint' }, readings: { source: 'WHOOP', at: '2026-12-21T12:00:00.000Z', readiness: 44 }, deviceAverages: { readiness: { value: 44, unit: '%', deltaPct: null } } } });
      assert.equal(out.code, 200);
      return systemOf(w.modelCalls[w.modelCalls.length - 1]);
    };
    for (const message of ['What should I focus on this month?', 'I am a 400 m sprinter chasing the world record. Based on my profile, what should I focus on this month?', 'How did I sleep last night?']) {
      assert.doesNotMatch(await asked(message), /Available product catalog/, `${message} is not a shopping question`);
    }
    for (const message of ['Which supplements fit my regimen?', 'How much is creatine in the store?', 'What should I buy?', 'how much does it cost?']) {
      assert.match(await asked(message), /Available product catalog[\s\S]*Whey Protein Isolate/, `${message} is about the store`);
    }
    const system = systemOf(w.modelCalls[0]);
    const last = system.split('\n').filter(Boolean).pop()!;
    assert.match(last, /^Last reminder: answer the member's current message first and in plain words/);
    assert.match(last, /never its opening line, and the intake question is never repeated/);
    assert.match(system, /the change against the week before — null when there is no earlier week to compare, which says nothing about a trend\): \{"readiness":\{"value":44,"unit":"%","deltaPct":null\}\}/, 'a missing earlier week is not presented as "no change"');
  } finally { w.restore(); }
});

test('coach — a spoken question gets the short spoken-style answer', async () => {
  const w = stubWorld({ reply: 'Keep the week steady: sleep first, then your track sessions.' });
  try {
    const out = await ask({ message: 'What should I focus on this month?', memory: false, source: 'voice', context: {} });
    assert.equal(out.code, 200);
    assert.match(systemOf(w.modelCalls[0]), /read aloud[\s\S]*two or three short sentences/);
    assert.ok((w.modelCalls[0].max_tokens ?? 999) <= 200, 'a spoken answer is capped short');
    assert.equal((await ask({ message: 'What should I focus on this month?', memory: false, source: 'somewhere-else', context: {} })).code, 200);
    assert.doesNotMatch(systemOf(w.modelCalls[1]), /read aloud/, 'an unknown source is treated as typed');
  } finally { w.restore(); }
});

test('coach — a reply that states an amount of a supplement or tells the member what to do is replaced', async () => {
  const cases: [string, RegExp | null][] = [
    ['Take 200 mg of magnesium every evening.', /can.t suggest an amount of any supplement/],
    ['Studies use 3 g of creatine a day, so 3 g would suit you.', /can.t suggest an amount of any supplement/],
    ['you should take it with breakfast', /decision for a licensed clinician or pharmacist/],
    ['You have a vitamin D deficiency — start a supplement now.', /decision for a licensed clinician or pharmacist/],
    ['I can diagnose this from your readings.', /decision for a licensed clinician or pharmacist/],
    ['A common protein target for athletes is about 1.6 g per kg of body weight, from food.', null],
    ['Your vitamin D was 48 ng/mL at your last panel, which you can review with a pharmacist.', null],
    ['Your AM pack lists Magnesium Glycinate (Elemental 400mg).', null],
  ];
  const w = stubWorld({ reply: (call) => JSON.parse(call.messages[call.messages.length - 1].content).text });
  try {
    for (const [text, expected] of cases) {
      const out = await ask({ message: JSON.stringify({ text }), memory: false, source: 'chat', context: {} });
      assert.equal(out.code, 200, text);
      const reply = (out.body as { reply: string }).reply;
      if (expected) assert.match(reply, expected, text); else assert.equal(reply, text);
    }
  } finally { w.restore(); }
});

test('coach — when the first model fails the next one answers, inside one call; nothing is invented when all fail', async () => {
  const w = stubWorld({ reply: (call) => (call.model === 'grok-4.3' ? null : 'The second model answered.') });
  try {
    const out = await ask({ message: 'How is my plan today?', memory: false, source: 'chat', context: {} });
    assert.equal(out.code, 200);
    assert.equal((out.body as { reply: string }).reply, 'The second model answered.');
    assert.deepEqual(w.modelCalls.map((c) => c.model), ['grok-4.3', 'grok-4-fast']);
  } finally { w.restore(); }
  const dead = stubWorld({ reply: () => null });
  try {
    const out = await ask({ message: 'How is my plan today?', memory: false, source: 'chat', context: {} });
    assert.equal(out.code, 502, 'the client then says the live AI did not answer — never a made-up reply');
  } finally { dead.restore(); }
  const gem = stubWorld({ reply: () => null, gemini: true });
  try {
    const out = await ask({ message: 'How is my plan today?', memory: false, source: 'chat', context: {} });
    assert.equal(out.code, 200);
    assert.match((out.body as { reply: string }).reply, /Gemini says/);
  } finally { gem.restore(); }
});

test('coach — asking the same question again is answered fresh: the earlier exchange is not replayed to the model', async () => {
  // measured live: an answer given before a correction came back word for word, three runs in a row
  const w = stubWorld({ reply: 'Speed endurance first.', memory: [
    { role: 'user', content: 'What should my training focus be this month as a 400 m sprinter?' },
    { role: 'assistant', content: 'Your readiness score of 44 % and HRV of 32 ms point to focusing on recovery.' },
    { role: 'user', content: 'How did I sleep last night?' },
    { role: 'assistant', content: 'Your latest from WHOOP: sleep 7.6 h.' },
    { role: 'user', content: 'What should my training focus be this month as a 400 m sprinter?' },
  ] });
  try {
    const out = await ask({ message: 'What should my training focus be this month, as a 400 m sprinter?', memory: true, source: 'chat', context: {} });
    assert.equal(out.code, 200);
    assert.equal((out.body as { usedMemory: boolean }).usedMemory, true, 'the other turns are still remembered');
    assert.deepEqual(w.modelCalls[0].messages.map((m) => [m.role, m.content]),
      [['system', w.modelCalls[0].messages[0].content], ['user', 'How did I sleep last night?'], ['assistant', 'Your latest from WHOOP: sleep 7.6 h.'], ['user', 'What should my training focus be this month, as a 400 m sprinter?']],
      'the earlier question and the earlier answer to it are both left out');
    assert.match(w.modelCalls[0].messages[0].content, /An earlier answer of yours is not a fact to repeat/);
  } finally { w.restore(); }
  // an older identical exchange (beyond the recent turns) is not quoted back as a note either
  const old = [{ role: 'user', content: 'Which supplements fit my regimen?' }, { role: 'assistant', content: 'Creatine fits.' }];
  const w2 = stubWorld({ reply: 'From the current catalog.', memory: [...old, ...Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `filler turn ${i}` }))] });
  try {
    await ask({ message: 'Which supplements fit my regimen?', memory: true, source: 'chat', context: {} });
    const system = systemOf(w2.modelCalls[0]);
    assert.doesNotMatch(system, /Creatine fits/, 'the identical older exchange is not quoted back');
  } finally { w2.restore(); }
});

test('coach — with memory on, earlier turns are sent and the new turn is saved under the member’s own token', async () => {
  const w = stubWorld({ reply: 'Your evening sessions are on file.', memory: [{ role: 'user', content: 'I train on the track at 6 am.' }, { role: 'assistant', content: 'Noted — early track sessions.' }] });
  try {
    const out = await ask({ message: 'When do I usually train?', memory: true, source: 'chat', context: {} });
    assert.equal(out.code, 200);
    assert.equal((out.body as { usedMemory: boolean }).usedMemory, true);
    assert.deepEqual(w.modelCalls[0].messages.map((m) => [m.role, m.content]), [['system', w.modelCalls[0].messages[0].content], ['user', 'I train on the track at 6 am.'], ['assistant', 'Noted — early track sessions.'], ['user', 'When do I usually train?']]);
    const save = w.calls.find((c) => /assistant_memory/.test(c.url) && c.init?.method === 'POST')!;
    const rows = JSON.parse(String(save.init?.body)) as { user_id: string; role: string; content: string }[];
    assert.deepEqual(rows.map((r) => [r.role, r.content]), [['user', 'When do I usually train?'], ['assistant', 'Your evening sessions are on file.']]);
    assert.ok(rows.every((r) => r.user_id === USER.id));
    assert.equal((save.init?.headers as Record<string, string>).Authorization, AT, 'the turn is written as the member, under row-level security');
    assert.equal((out.body as { remembered: boolean }).remembered, true);
  } finally { w.restore(); }
});
