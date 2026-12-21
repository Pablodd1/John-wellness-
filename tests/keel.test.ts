import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_PRODUCTS, SYNTHETIC_USERS } from '../src/data';
import { demoProfile } from '../src/lib/plan';
import { priceCart } from '../src/lib/money';
import { respond, type KeelAction, type KeelReply, type KeelState } from '../src/lib/keel';
import { applyKeelAction } from '../src/lib/keelSession';
import type { SubscriptionRow } from '../src/lib/dataService';

/** The voice engine replaces any reply matching this with a generic line — Keel must never produce one. */
const ENGINE_LINT = /\b(you (need|must|should|have) (to )?(take|buy|start|stop|use)|you are (deficient|sick|ill)|you have (an? )?(disease|disorder|condition|deficiency|illness)|diagnos\w*|prescrib\w*)\b/i;

const at = (hour: number, minute = 0) => {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
};

function persona(id: 'u1' | 'u2' | 'u4', hour = 10): KeelState {
  const seed = SYNTHETIC_USERS.find((u) => u.id === id)!;
  return {
    user: { ...demoProfile(seed) }, catalog: MOCK_PRODUCTS, cart: [], price: priceCart([]), subscriptions: [],
    history: [], pending: null, now: at(hour), source: 'text',
  };
}

/** One turn exactly the way the app plays it: record both sides, then perform the action. */
function chat(s: KeelState, text: string): KeelReply {
  const reply = respond(text, s);
  s.history.push({ role: 'user', text });
  s.history.push({ role: 'assistant', text: reply.text, topic: reply.topic, eventId: reply.eventId, productId: reply.productId, asked: reply.asked });
  s.pending = reply.pending ?? null;                       // a new request always drops an older confirmation
  if (reply.declined) s.declined = true;
  if (reply.action) {
    const draft = { user: s.user, cart: s.cart, subscriptions: s.subscriptions };
    applyKeelAction(draft, reply.action, s.catalog);
    s.user = draft.user;
    s.cart = draft.cart;
    s.subscriptions = draft.subscriptions;
  }
  s.price = priceCart(s.cart);
  assert.doesNotMatch(reply.text, ENGINE_LINT, `reply would be swallowed by the voice engine: ${reply.text}`);
  return reply;
}

const sub = (id: string, productId: string, patch: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id, product_id: productId, product_name: `1 × KEEL ${productId.includes('am') ? 'AM' : 'PM'}`, dosage: null, cadence_days: 30, status: 'active',
  next_delivery: '2027-01-18', ...patch,
});

test('Alex — the day is summarised with honest tense and sources, never calling a past event upcoming', () => {
  const s = persona('u1', 10);
  const r = chat(s, 'What does my day look like?');
  assert.equal(r.handled, true);
  assert.match(r.text, /Earlier today: 9 a\.m\. Review blood panel with clinician/i);
  assert.match(r.text, /Still ahead: 12:30 p\.m\. Team planning and 6:30 p\.m\./);
  assert.doesNotMatch(r.text, /Still ahead[^.]*9 a\.m\./);
  assert.match(r.text, /WHOOP sample/);
  assert.match(r.text, /0 of 3 scheduled items logged/);
});

test('Alex — why the ride is easy cites the sample trend, without a diagnosis', () => {
  const s = persona('u1');
  const r = chat(s, 'Why is my ride easy?');
  assert.match(r.text, /HRV at 45 ms/);
  assert.match(r.text, /Source: WHOOP sample readings/);
  assert.doesNotMatch(r.text, /diagnos|prescri|overtrain/i);
  const why = chat(s, 'Why?');
  assert.equal(why.topic, 'ride');
  assert.ok(why.text.length > 40);
});

test('Alex — lunch overlaps the noon meeting; removing it removes the reminder', () => {
  const s = persona('u1');
  const lunch = chat(s, 'What should I do about lunch?');
  assert.match(lunch.text, /12:30 p\.m\. overlaps lunch/i);
  assert.match(lunch.text, /remove that meeting/i);
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'remove-event');
  assert.equal(s.user.calendar?.some((e) => e.id === 'work'), false);
  const after = chat(s, "What's on my calendar?");
  assert.doesNotMatch(after.text, /overlaps lunch|Team planning/);
  assert.match(after.text, /6:30 p\.m\./);
});

test('Alex — a hypothetical never edits the calendar', () => {
  const s = persona('u1');
  const r = chat(s, 'What if I skip the noon meeting?');
  assert.equal(r.action, undefined);
  assert.equal(r.pending, undefined);
  assert.match(r.text, /I haven’t changed anything/i);
  assert.equal(s.user.calendar?.some((e) => e.id === 'work'), true);
});

test('Alex — packs and logging by voice: confirm, then exactly one log and 33%', () => {
  const s = persona('u1');
  const pack = chat(s, 'What is in my midday pack?');
  assert.match(pack.text, /Midday pack contains Creatine Monohydrate/i);
  assert.match(pack.text, /\$28\.00/);
  assert.match(pack.text, /Not logged yet/i);
  const ask = chat(s, 'Log the midday pack');
  assert.equal(ask.action, undefined, 'nothing is logged before the confirmation');
  assert.equal(s.user.completed, undefined);
  assert.equal(ask.pending?.kind, 'confirm');
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'log');
  assert.match(yes.text, /1 of 3 scheduled items logged \(33%\)/);
  const again = chat(s, 'Did I log it?');
  assert.match(again.text, /1 of 3/);
  const dup = chat(s, 'Yes');
  assert.equal(dup.action, undefined, 'a repeated yes after the log never logs twice');
  assert.equal(s.user.completed?.length, 1);
  const left = chat(s, 'What have I already logged?');
  assert.match(left.text, /Still to take: Electrolyte Balance Complex and Magnesium Glycinate/);
});

test('Alex — what to buy: stock and duplicates, never an automatic cart change', () => {
  const s = persona('u1');
  const r = chat(s, 'What do I need to buy?');
  assert.match(r.text, /Running low: Electrolyte Balance Complex \(3 days left\)/i);
  assert.match(r.text, /Buying is optional/i);
  assert.equal(r.action, undefined);
  assert.equal(s.cart.length, 0);
});

test('Alex — blood panel with exact units and source; DNA is not a genotype', () => {
  const s = persona('u1');
  const labs = chat(s, 'What does my blood panel say?');
  assert.match(labs.text, /ApoB 65 mg\/dL/);
  assert.match(labs.text, /HbA1c 4\.9%/);
  assert.match(labs.text, /Source: the sample panel entered in Intake/i);
  const dna = chat(s, 'Does my DNA mean I should take more?');
  assert.match(dna.text, /not a verified genotype/i);
  assert.match(dna.text, /genetics professional/i);
  assert.doesNotMatch(dna.text, /\b(mg|dose of \d)/i);
});

test('voice command list — read-only commands navigate directly and read back real state', () => {
  const s = persona('u1');
  const tab = (r: KeelReply) => (r.action as { tab?: string } | undefined)?.tab;
  assert.equal(tab(chat(s, 'Open my regimen')), 'supplements');
  assert.equal(tab(chat(s, 'Show my cart')), 'cart');
  assert.match(s.history.at(-1)?.text ?? '', /Your cart is empty/);
  assert.equal(tab(chat(s, 'Go to the store')), 'marketplace');
  assert.equal(tab(chat(s, 'Go back to my profile')), 'profile');
  assert.equal(chat(s, 'Show my last order').action?.type, 'navigate');
});

test('voice command list — add the midday pack: decline once, approve once, exactly one line', () => {
  const s = persona('u1');
  const ask = chat(s, 'Add the midday pack');
  assert.match(ask.text, /1 × Keel Midday pack \(Creatine Monohydrate\) for \$28\.00 each, one-time/i);
  assert.match(ask.text, /\$40\.30 in total/i);          // 28.00 + 9.99 shipping + 2.31 sample tax
  assert.equal(ask.action, undefined);
  const no = chat(s, 'No');
  assert.equal(no.action, undefined);
  assert.equal(s.cart.length, 0);
  chat(s, 'Add the midday pack');
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'add-to-cart');
  assert.equal(s.cart.length, 1);
  assert.equal(s.cart[0].id, 'keel-midday-p6');
  chat(s, 'Yes');
  assert.equal(s.cart.length, 1, 'a repeated yes never adds twice');
  const total = chat(s, 'How much is my cart?');
  assert.match(total.text, /\$40\.30 in total/i);
  chat(s, 'Remove the midday pack');
  const removed = chat(s, 'Yes');
  assert.equal(removed.action?.type, 'remove-from-cart');
  assert.match(chat(s, 'How much is my cart?').text, /Your cart is empty/);
});

test('voice command list — checkout is never completed by voice', () => {
  const s = persona('u1');
  chat(s, 'Add the AM pack'); chat(s, 'Yes');
  const r = chat(s, 'Check out now');
  assert.equal(r.action?.type, 'navigate');
  assert.match(r.text, /nothing is ordered by voice/i);
  assert.equal(s.cart.length, 1);
});

test('reorder restores the original quantities as a one-time purchase at current prices', () => {
  const s = persona('u1');
  s.orders = [{ id: 'o1', order_number: 'KEL-1002', total: 99.84, payment_status: 'test_simulated', fulfillment_status: 'Demo', shipping_address: null, created_at: new Date().toISOString(),
    items: [{ product_id: 'keel-am-p4', name: 'KEEL AM · Electrolyte Balance Complex', quantity: 2 }, { product_id: 'keel-midday-p6', name: 'KEEL Midday · Creatine Monohydrate', quantity: 1 }, { product_id: 'keel-pm-p2', name: 'KEEL PM · Magnesium Glycinate', quantity: 1 }] },
    { id: 'o0', order_number: 'KEL-1001', total: 40.30, payment_status: 'test_simulated', fulfillment_status: 'Demo', shipping_address: null, created_at: new Date().toISOString(),
      items: [{ product_id: 'keel-midday-p6', name: 'KEEL Midday · Creatine Monohydrate', quantity: 1 }] }];
  const spend = chat(s, 'How much have I spent?');
  assert.match(spend.text, /\$140\.14 across 2 orders/);
  const last = chat(s, 'Show my last order');
  assert.match(last.text, /KEL-1002/);
  assert.doesNotMatch(last.text, /KEL-1001/, 'the latest-order answer quotes only the latest order');
  const ask = chat(s, 'Reorder my last order');
  assert.match(ask.text, /2 × Keel AM · Electrolyte Balance Complex, 1 × Keel Midday · Creatine Monohydrate and 1 × Keel PM · Magnesium Glycinate/i);
  assert.match(ask.text, /one-time/i);
  chat(s, 'Yes');
  assert.equal(s.cart.reduce((n, l) => n + l.quantity, 0), 4);
  assert.ok(s.cart.every((l) => l.subscription === false), 'no silent subscription');
});

test('subscriptions — pause, resume, skip, cadence and cancel all confirm first and read back', () => {
  const s = persona('u1');
  s.subscriptions = [sub('s1', 'keel-am-p4')];
  const ask = chat(s, 'Pause my AM subscription');
  assert.match(ask.text, /Pause your am auto-delivery\?/i);
  assert.equal(s.subscriptions[0].status, 'active');
  chat(s, 'Yes');
  assert.equal(s.subscriptions[0].status, 'paused');
  chat(s, 'Resume my AM subscription'); chat(s, 'Yes');
  assert.equal(s.subscriptions[0].status, 'active');
  chat(s, 'Skip my AM subscription');
  const skip = chat(s, 'Yes');
  assert.match(skip.text, /Jan 18 to Feb 17/i);
  assert.equal(s.subscriptions[0].next_delivery, '2027-02-17');
  chat(s, 'Change my AM subscription to 45 days');
  const cadence = chat(s, 'Yes');
  assert.equal(s.subscriptions[0].cadence_days, 45);
  assert.match(cadence.text, /is unaffected; the cycles after it follow the new cadence/i);
  chat(s, 'Cancel my AM subscription'); chat(s, 'Yes');
  assert.equal(s.subscriptions[0].status, 'cancelled');
  const again = chat(s, 'Pause my AM subscription');
  assert.match(again.text, /no matching auto-delivery/i);
});

test('calendar by voice — add with a time, then it is on the agenda', () => {
  const s = persona('u1');
  const ask = chat(s, 'Add a 3 p.m. meeting called vendor call');
  assert.match(ask.text, /Add “Vendor call” at 3 p\.m\. today\?/);
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'add-event');
  if (yes.action?.type === 'add-event') assert.equal(yes.action.event.kind, 'meeting');
  assert.match(chat(s, "What's on my calendar?").text, /3 p\.m\. Vendor call/);
  assert.match(chat(s, 'What about tomorrow?').text, /Nothing is on your calendar tomorrow/);
});

test('calendar — a named day is honoured, the event name stays clean, and it can be removed by name alone', () => {
  const s = persona('u1');
  const ask = chat(s, 'Add a meeting called Demo Sync tomorrow at 3pm');
  assert.match(ask.text, /Add “Demo Sync” at 3 p\.m\. tomorrow\?/, ask.text);
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'add-event');
  if (yes.action?.type === 'add-event') {
    const at = new Date(yes.action.event.starts_at);
    assert.equal(at.getHours(), 15);
    assert.equal(Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(s.now.getFullYear(), s.now.getMonth(), s.now.getDate()).getTime()) / 86_400_000), 1, 'one day ahead');
  }
  assert.match(chat(s, 'What is on my calendar tomorrow?').text, /Tomorrow: 3 p\.m\. Demo Sync/);
  assert.doesNotMatch(chat(s, "What's on my calendar?").text, /Demo Sync/, 'today is untouched');
  const remove = chat(s, 'Remove Demo Sync');
  assert.match(remove.text, /Remove Demo Sync at 3 p\.m\. tomorrow\?/, remove.text);
  assert.equal(chat(s, 'Yes').action?.type, 'remove-event');
  assert.match(chat(s, 'What about tomorrow?').text, /Nothing is on your calendar tomorrow/);
});

test('calendar — phrasings that used to give the wrong name or the wrong day', () => {
  const cases: [string, string, number][] = [
    ['Add Demo Sync at 3pm tomorrow', 'Demo Sync', 15],
    ['put my flight to Madrid at 6pm tomorrow', 'Flight to Madrid', 18],
    ['add lunch with Sam at noon', 'Lunch with Sam', 12],
    ['schedule a dentist appointment on friday at 9:30 am', 'Dentist appointment', 9],
    ['add a call with the team at 3', 'Call with the team', 15],
    ['add a meeting with the team at 3pm', 'Meeting with the team', 15],
    ['Add a meeting at 3pm called Vendor call', 'Vendor call', 15],
    ['create a 7 a.m. workout called easy spin', 'Easy spin', 7],
  ];
  for (const [text, title, hour] of cases) {
    const reply = chat(persona('u1'), text);
    assert.ok(reply.text.startsWith(`Add “${title}” at `), `${text} → ${reply.text}`);
    assert.equal(reply.pending?.kind, 'confirm', text);
    if (reply.pending?.kind === 'confirm' && reply.pending.action.type === 'add-event') {
      assert.equal(new Date(reply.pending.action.event.starts_at).getHours(), hour, text);
    }
  }
  // An event added later the same day is read back as still ahead, with honest tense.
  const evening = persona('u1', 20);
  chat(evening, 'Add a meeting called late review at 9pm');
  chat(evening, 'Yes');
  assert.match(chat(evening, "What's on my calendar?").text, /Earlier today: [\s\S]*Still ahead: 9 p\.m\. Late review/);
});

test('a preference is saved only after confirmation and never touches the regimen', () => {
  const s = persona('u1');
  const before = JSON.stringify(s.user.inventory);
  const ask = chat(s, 'I prefer an evening reminder');
  assert.match(ask.text, /Save “evening reminders” as a preference\?/i);
  chat(s, 'Yes');
  assert.equal(JSON.stringify(s.user.inventory), before);
});

test('Sarah — missing data: one optional goal question, then the goal drives the next answer', () => {
  const s = persona('u2');
  const day = chat(s, 'What does my day look like?');
  assert.equal((day.text.match(/\?/g) ?? []).length, 1, 'exactly one question');
  assert.match(day.text, /Which goal would you like to focus on\? You can skip this\./);
  assert.doesNotMatch(day.text, /ApoB|HbA1c|Electrolyte|Creatine|Magnesium/);
  const goal = chat(s, 'Sleep optimization');
  assert.equal(goal.action?.type, 'set-goal');
  assert.deepEqual(s.user.goals, ['Sleep Optimization']);
  const next = chat(s, "What's my plan for today?");
  assert.match(next.text, /Protect a quiet wind-down before bed/);
  assert.equal((next.text.match(/\?/g) ?? []).length, 1);
  assert.match(next.text, /Would you like to add any current medications/i);
  chat(s, "I'd rather not say");
  const later = chat(s, 'Tell me about my routine');
  assert.doesNotMatch(later.text, /medications\?/i, 'a declined question is never asked again');
});

test('Sarah — never borrows Alex’s labs, cart, orders or logged items', () => {
  const alex = persona('u1');
  chat(alex, 'Add the midday pack'); chat(alex, 'Yes');
  chat(alex, 'Log the PM pack'); chat(alex, 'Yes');
  const s = persona('u2');                                    // a separate session, like a new tab
  const day = chat(s, 'What does my day look like?');
  assert.doesNotMatch(day.text, /ApoB|HbA1c|Electrolyte|Creatine|Magnesium/i);
  assert.match(day.text, /8:30 a\.m\./);
  assert.match(chat(s, 'How much is my cart?').text, /Your cart is empty/);
  assert.match(chat(s, 'Did I log it?').text, /0 of 1 scheduled items logged/);
  assert.match(chat(s, 'How much have I spent?').text, /No simulated orders yet/);
  assert.equal(alex.cart.length, 1, 'Alex’s session is untouched');
});

test('Sarah — wearable off removes sample readings from the answers', () => {
  const s = persona('u2');
  assert.match(chat(s, 'How did I sleep?').text, /Oura Ring sample/i);
  const off = chat(s, 'Turn off my wearable');
  assert.equal(off.action?.type, 'set-device');
  const after = chat(s, 'How did I sleep?');
  assert.match(after.text, /No wearable sample is selected/i);
  assert.doesNotMatch(after.text, /\d+(\.\d+)? (ms|hours)/);
});

test('David — no travel is invented, no device data until a source is selected', () => {
  const s = persona('u4');
  const day = chat(s, "What's my day look like?");
  assert.match(day.text, /8:30 a\.m\./);
  assert.doesNotMatch(day.text, /flight|travel|airport|trip/i);
  assert.doesNotMatch(day.text, /\bms\b|\bbpm\b|sample/i);
  const on = chat(s, 'Use Whoop');
  assert.equal(on.action?.type, 'set-device');
  assert.match(chat(s, 'How is my readiness?').text, /WHOOP sample/);
});

test('boundaries — emergencies first, medication questions go to a clinician, open questions are not invented', () => {
  const s = persona('u1');
  assert.match(chat(s, 'I have chest pain').text, /call 911/i);
  const med = chat(s, 'Can I take 10 mg of melatonin with my medication?');
  assert.equal(med.handled, true);
  assert.match(med.text, /clinician or pharmacist/i);
  assert.doesNotMatch(med.text, /\b10 mg\b/);
  const open = chat(s, 'Compare zone 2 training versus HIIT for mitochondrial density');
  assert.equal(open.handled, false, 'the caller decides whether an AI model may answer');
  assert.equal(open.action, undefined);
});

test('an empty or unknown request changes nothing', () => {
  const s = persona('u1');
  assert.equal(chat(s, 'Add it').action, undefined);
  assert.equal(chat(s, 'Add the pack').pending, undefined);
  assert.match(chat(s, 'Add the pack').text, /Which pack/i);
  assert.equal(s.cart.length, 0);
});

test('cart — quantities as words or digits, never a percentage, a day count or a digit in a product name', () => {
  const cases: [string, number, boolean][] = [
    ['add two am packs on 15% auto-delivery', 2, true],
    ['Add 2 AM packs on auto-delivery', 2, true],
    ['add a couple of pm packs', 2, false],
    ['add three midday packs', 3, false],
    ['add the am pack on 30-day auto-delivery', 1, true],
    ['add the am pack every 30 days', 1, true],
    ['add the midday pack at 3 p.m.', 1, false],
    ['add 9 am packs', 9, false],
    ['add 40 am packs', 9, false],
  ];
  for (const [text, quantity, subscription] of cases) {
    const reply = chat(persona('u1'), text);
    assert.ok(reply.text.startsWith(`Add ${quantity} × Keel `), `${text} → ${reply.text}`);
    if (reply.pending?.kind === 'confirm' && reply.pending.action.type === 'add-to-cart') {
      assert.deepEqual(reply.pending.action.items.map((i) => [i.quantity, i.subscription]), [[quantity, subscription]], text);
    } else assert.fail(`${text} did not ask for confirmation`);
  }
  // Two AM units on auto-delivery: $51.00 merchandise, $9.99 shipping, $4.21 tax.
  const s = persona('u1');
  chat(s, 'add two am packs on auto-delivery');
  assert.match(chat(s, 'Yes').text, /\$51\.00 plus \$9\.99 sample shipping and \$4\.21 sample tax, \$65\.20 in total/);
});

test('cart and order answers carry an incidental page change — Quick Assist skips it; a navigation command does not', () => {
  const summary = chat(persona('u1'), 'How much is my cart?');
  if (summary.action?.type !== 'navigate') assert.fail('cart answer should offer the cart page');
  assert.equal(summary.action.incidental, true);
  const command = chat(persona('u1'), 'Open my regimen');
  if (command.action?.type !== 'navigate') assert.fail('navigation command should navigate');
  assert.equal(command.action.incidental, undefined);
});

test('calendar — an event for tomorrow can still be removed by name late in the day', () => {
  // "later events" start at the beginning of tomorrow, not 24 hours from now: after 3 p.m. an event
  // for tomorrow at 3 p.m. used to fall outside the search and "Remove Demo Sync" went unanswered.
  for (const hour of [0, 9, 15, 16, 23]) {
    const s = persona('u1', hour);
    chat(s, 'Add a meeting called Demo Sync tomorrow at 3pm');
    chat(s, 'Yes');
    const remove = chat(s, 'Remove Demo Sync');
    assert.match(remove.text, /Remove Demo Sync at 3 p\.m\. tomorrow\?/, `at ${hour}:00 → ${remove.text}`);
    assert.equal(chat(s, 'Yes').action?.type, 'remove-event');
  }
});

test('goals — a question about focus is answered, not turned into a goal change', () => {
  const s = persona('u1');
  s.user.goals = ['Muscle Growth & Strength'];
  const reply = chat(s, 'What should I focus on this month?');
  assert.doesNotMatch(reply.text, /Set your goal to/, reply.text);
  assert.equal(reply.pending ?? null, null, 'nothing is queued for confirmation');
  const command = chat(persona('u1'), 'Focus on joint recovery');
  assert.match(command.text, /Set your goal to|already your goal/, command.text);
});

test('goals — a mid-sentence guidance question goes to the coach, not a goal change', () => {
  const s = persona('u1');
  s.user.goals = ['Muscle Growth & Strength'];
  const reply = chat(s, 'I am a 400 m sprinter chasing the world record. Based on my profile, what should I focus on this month?');
  assert.doesNotMatch(reply.text, /Set your goal to/, reply.text);
  assert.equal(reply.handled, false, 'the open question reaches the member coach');
  const recall = chat(s, 'What is my goal?');
  assert.match(recall.text, /Your goal is/, recall.text);
  const command = chat(s, 'Focus on joint recovery');
  assert.match(command.text, /Set your goal to|already your goal/, command.text);
});

test('profile intake — age and sport given in one sentence are confirmed, then saved', () => {
  const s = persona('u1');
  const ask = chat(s, 'My age is 19 and my sport is 400 meter sprint');
  assert.match(ask.text, /Got it — age 19 and sport “400 meter sprint”\. Save that to your profile\?/, ask.text);
  assert.equal(ask.pending?.kind, 'confirm');
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'set-profile');
  if (yes.action?.type === 'set-profile') {
    assert.equal(yes.action.age, 19);
    assert.equal(yes.action.sport, '400 meter sprint');
  }
  assert.match(yes.text, /Saved. Your profile now carries age 19 and sport/);
});

test('profile intake — a chatty sentence, a name, recall, and safety', () => {
  const s = persona('u1');
  const chat2 = chat(s, 'I am a 400 meter sprinter chasing the world record');
  assert.match(chat2.text, /Got it — sport “400 meter sprinter”\. Save that to your profile\?/, chat2.text);
  const name = chat(persona('u1'), 'My name is john carter');
  assert.match(name.text, /Got it — name John Carter\. Save that to your profile\?/, name.text);
  const recall = chat(s, 'What is my sport?');
  assert.match(recall.text, /Your sport on file is|not on your profile yet/, recall.text);
  assert.equal(recall.pending, undefined, 'a recall never queues a confirmation');
  const tired = chat(s, 'I am tired');
  assert.doesNotMatch(tired.text, /Save (age|sport|name)/, 'a feeling is not a profile fact');
  const bad = chat(s, 'My age is 400');
  assert.match(bad.text, /did not catch that/i, bad.text);
  const nav = chat(persona('u1'), 'How much is my cart?');
  assert.doesNotMatch(nav.text, /Save |did not catch/i, 'the intake rule must not swallow other questions');
});

test('packs — "build my packs" drafts three sample packs and adds them on confirmation', () => {
  const s = persona('u1');
  const ask = chat(s, 'Build my packs');
  assert.match(ask.text, /Drafted from your profile/, ask.text);
  assert.match(ask.text, /SAMPLES/, 'the sample label is stated');
  assert.match(ask.text, /Training:/, 'training guidance rides along');
  const yes = chat(s, 'Yes');
  assert.equal(yes.action?.type, 'add-products');
  if (yes.action?.type === 'add-products') {
    assert.equal(yes.action.products.length, 4, 'three packs + one store pick without duplicating omega-3');
    assert.ok(yes.action.products.filter((p) => p.id.startsWith('sample-')).length === 3);
    assert.ok(yes.action.products.every((p) => p.category !== 'Peptide'));
  }
  const again = chat(persona('u1'), 'What is my regimen?');
  assert.doesNotMatch(again.text, /Drafted/, 'navigation is untouched');
});
