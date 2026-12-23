import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_PRODUCTS } from '../src/data';
import { memberProfile } from '../src/lib/plan';
import { priceCart } from '../src/lib/money';
import { respond, type KeelState } from '../src/lib/keel';

// What the local rules say to a signed-in member (not a demo character). A member's readings are
// their own, from a linked device or an import; the rules must never offer them a "sample".

function member(readings?: KeelState['readings'], extra: Record<string, unknown> = {}): KeelState {
  const user = { ...memberProfile('john', null), name: 'John', goals: ['Sleep Optimization'], inventory: [], calendar: [], ...extra };
  return { user, catalog: MOCK_PRODUCTS, cart: [], price: priceCart([]), subscriptions: [], history: [], pending: null, now: new Date(), source: 'text', readings };
}

// WHOOP's documented shape: recovery is already a percentage
const LAST_NIGHT = { source: 'WHOOP', at: '2026-12-21T12:00:00.000Z', sleep_hours: 7.6, hrv_ms: 32, resting_hr: 64, readiness: 44 };

test('member readings — "how did I sleep" is answered from the member’s own device', () => {
  const reply = respond('How did I sleep last night?', member(LAST_NIGHT));
  assert.equal(reply.handled, true);
  assert.match(reply.text, /Your latest from WHOOP \(Dec 21\): sleep 7\.6 h, HRV 32 ms, resting heart rate 64 bpm and readiness 44%\./);
  assert.doesNotMatch(reply.text, /sample|Devices & reports|preview/i);
  assert.match(respond('What is my readiness?', member(LAST_NIGHT)).text, /readiness 44%/);
  assert.match(respond('Sync my whoop', member(LAST_NIGHT)).text, /Your latest from WHOOP/);
});

test('member readings — nothing invented when no reading is on file, and only what exists when some are', () => {
  const none = respond('How did I sleep last night?', member(undefined));
  assert.equal(none.handled, true);
  assert.match(none.text, /No device readings are on file yet\. Connect WHOOP, or import a wearable export, in Profile → Connections & Wearables\./);
  assert.doesNotMatch(none.text, /0 out of 100|undefined|sample/);
  const partial = respond('How is my HRV?', member({ source: 'Oura import', at: '2026-12-21T12:00:00.000Z', sleep_hours: 7.1 }));
  assert.match(partial.text, /Your latest from Oura import \(Dec 21\): sleep 7\.1 h\./);
});

test('member readings — a general sleep question stays open for the coach, and so does a question about a session', () => {
  const open = respond('How can I sleep better?', member(LAST_NIGHT));
  assert.equal(open.handled, false, 'general wellness advice is not a readings lookup');
  const why = respond('Why is my training session easy this week?', member(LAST_NIGHT));
  assert.equal(why.handled, false, 'the sample-trend explanation is a demo-character answer');
  assert.doesNotMatch(why.text, /undefined|sample shows HRV/);
});

test('member labs — the member’s own values are described as theirs, never as a sample panel', () => {
  const labs = { bloodwork: { apoB: 65, hba1c: 4.9, fastingGlucose: 82, vitaminD: 75 } };
  const reply = respond('What were my lab results?', member(LAST_NIGHT, { baselineDiagnostics: labs }));
  assert.equal(reply.handled, true);
  assert.match(reply.text, /ApoB 65 mg\/dL.*HbA1c 4\.9%/);
  assert.match(reply.text, /Source: the values entered in Intake\. Ask a licensed clinician or pharmacist/);
  assert.doesNotMatch(reply.text, /sample panel/i);
  assert.match(respond('What were my lab results?', member(LAST_NIGHT)).text, /No blood panel is on file/);
});

test('member goals — a question is never saved as a goal, even right after Keel asked something', () => {
  const goals = ['Muscle Growth & Strength', 'Energy & Mitochondria', 'Sleep Optimization'];
  const s = member(LAST_NIGHT, { goals });
  // Keel's previous turn ended with one of its intake questions
  s.history.push(
    { role: 'user', text: 'How did I sleep last night?' },
    { role: 'assistant', text: 'Your latest from WHOOP. Would you like to add any current medications before reviewing supplements? You can skip this.', topic: 'readings', asked: 'Would you like to add any current medications before reviewing supplements?' },
  );
  const question = respond('I am a 400 m sprinter chasing the world record. Based on my profile, what should I focus on this month?', s);
  assert.equal(question.handled, false, 'an open question goes to the coach');
  assert.equal(question.pending, undefined, 'and queues nothing');
  assert.equal(question.action, undefined);
  // the word "focus" alone names no goal
  assert.equal(respond('I want to focus on the track this month', member(LAST_NIGHT, { goals })).action, undefined);
  // a real answer to Keel's own goal question is still saved, without a second confirmation
  const fresh = member(LAST_NIGHT, { goals: [] });
  fresh.history.push(
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'No goal is set yet. Which would you like to focus on?', topic: 'goal', asked: 'Which goal would you like to focus on?' },
  );
  const saved = respond('Sleep optimization', fresh);
  assert.equal(saved.handled, true);
  assert.match(saved.text, /Goal saved: Sleep Optimization/);
});

test('member goals — an open choice is answered only by a plain choice; any other message is answered for itself', () => {
  // reproduced live: asked "No goal is set yet. Which would you like to focus on?", the next message —
  // "How did I sleep last night?" — saved "Sleep Optimization" as the goal, with no confirmation
  const choice = () => ({
    kind: 'choose' as const, expiresAt: Date.now() + 45000,
    options: ['Sleep Optimization', 'Longevity & Biomarker Optimization', 'Cognitive Enhancement'].map((g) => ({ label: g, action: { type: 'set-goal' as const, goal: g }, done: `Goal saved: ${g}.` })),
  });
  const asked = member(LAST_NIGHT, { goals: [] });
  asked.pending = choice();
  const sleep = respond('How did I sleep last night?', asked);
  assert.equal(sleep.action, undefined, 'a question saves nothing, even though it contains the word "sleep"');
  assert.match(sleep.text, /Your latest from WHOOP/, 'it is answered for what it asks');
  assert.equal(sleep.pending, undefined, 'and the open choice lapses');
  const other = member(LAST_NIGHT, { goals: [] });
  other.pending = choice();
  assert.doesNotMatch(respond("What's in my cart?", other).text, /Choose one/, 'a different request is answered, not turned away');
  const sprint = member(LAST_NIGHT, { goals: [] });
  sprint.pending = choice();
  assert.equal(respond('I want to sleep better, what supplements help with recovery?', sprint).action, undefined, 'a long sentence is not a choice');
  const twoPacks = member(LAST_NIGHT, { goals: [] });
  twoPacks.pending = choice();
  assert.equal(respond('2 packs of creatine please', twoPacks).action?.type === 'set-goal' ? 'set-goal' : undefined, undefined, 'a number that is not an answer is not an ordinal');
  // a plain choice still works, in the forms a person uses
  const forms: [string, string][] = [['sleep', 'Sleep Optimization'], ['Sleep optimization', 'Sleep Optimization'], ['2', 'Longevity & Biomarker Optimization'], ['the second one', 'Longevity & Biomarker Optimization'], ['Option 3', 'Cognitive Enhancement'], ['cognitive', 'Cognitive Enhancement']];
  for (const [answer, goal] of forms) {
    const s = member(LAST_NIGHT, { goals: [] });
    s.pending = choice();
    const r = respond(answer, s);
    assert.deepEqual(r.action, { type: 'set-goal', goal }, answer);
    assert.equal(r.pending, null, answer);
  }
  const decline = member(LAST_NIGHT, { goals: [] });
  decline.pending = choice();
  assert.match(respond('no thanks', decline).text, /leave your goal as it is/);
});
