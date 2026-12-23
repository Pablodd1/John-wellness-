/**
 * Keel's one conversational brain for typed chat, Quick Assist and voice.
 *
 * Everything that can be answered from the current state is answered here,
 * deterministically and without a network round trip: navigation, the day's
 * plan, packs, logging, the cart, orders, labs, device readings, goals and
 * subscriptions. Mutations are never executed by this module — it returns
 * the action and the caller performs it, after the visitor confirms.
 *
 * Open questions come back with `handled: false`; the caller decides whether
 * an AI model is allowed to answer them. No answer here diagnoses, prescribes,
 * changes a dose or invents a missing value.
 */
import { addDays, format, isSameDay, parseISO, startOfDay } from 'date-fns';
import type { CalendarEvent, DemoOrder, Product, UserProfile } from '../types';
import type { PackSlot, PriceBreakdown, PriceLine } from './money';
import { fmt, isPackId, packSlotOf, priceCart, subUnitCents, toCents } from './money';
import { GOAL_OPTIONS } from './matchScore';
import { canPurchase, excludedProduct, isSamplePouch, packsFor, planFor, scheduled } from './plan';
import { buildProfilePlan, orderCatalog } from './packGen';
import type { SubscriptionRow } from './dataService';
import { clockWords } from './speech';

export type KeelTab = 'profile' | 'supplements' | 'cart' | 'research' | 'command' | 'community' | 'consent' | 'marketplace';
export type Cadence = 30 | 45 | 60 | 90;

export type CartAddition = { productId: string; quantity: number; subscription: boolean };

export type KeelAction =
  /** incidental: the page change is a convenience beside an answer, not the request itself */
  | { type: 'navigate'; tab: KeelTab; anchor?: 'daily-plan' | 'calendar' | 'orders'; incidental?: boolean }
  | { type: 'go-back' }
  | { type: 'add-to-cart'; items: CartAddition[] }
  | { type: 'remove-from-cart'; productId: string }
  | { type: 'clear-cart' }
  | { type: 'log'; productIds: string[]; done: boolean }
  | { type: 'add-event'; event: CalendarEvent }
  | { type: 'remove-event'; eventId: string }
  | { type: 'set-goal'; goal: string }
  | { type: 'set-device'; device: NonNullable<UserProfile['device']> }
  | { type: 'set-subscription'; subscriptionId: string; patch: Partial<SubscriptionRow> }
  | { type: 'set-preference'; key: 'reminder_time'; value: 'morning' | 'midday' | 'evening' }
  | { type: 'set-profile'; name?: string; age?: number; sport?: string; weeklyHours?: number }
  | { type: 'add-products'; products: Product[] };

export type KeelTurn = {
  role: 'user' | 'assistant';
  text: string;
  topic?: string;
  eventId?: string;
  productId?: string;
  /** the optional intake question this turn asked, if any */
  asked?: string;
};

export type KeelPending =
  | { kind: 'confirm'; action: KeelAction; label: string; done: string; expiresAt: number }
  | { kind: 'choose'; options: { label: string; action: KeelAction; done: string }[]; expiresAt: number };

export type KeelState = {
  user: UserProfile;
  catalog: Product[];
  cart: PriceLine[];
  price: PriceBreakdown;
  subscriptions: SubscriptionRow[];
  orders?: DemoOrder[];
  history: KeelTurn[];
  pending: KeelPending | null;
  now: Date;
  source: 'voice' | 'text' | 'quick-assist';
  /** the visitor declined the optional intake question — it is never asked again this session */
  declined?: boolean;
  /** a signed-in member's newest device readings; absent when none are on file (demo characters keep theirs in user.metrics) */
  readings?: MemberReadings;
};

/** A member's own readings, from a linked device or an imported file. A field is absent when it is not on file. */
export type MemberReadings = {
  source: string;
  /** when the newest of these readings was recorded (ISO) */
  at: string;
  sleep_hours?: number;
  hrv_ms?: number;
  resting_hr?: number;
  readiness?: number;
};

/** A member's newest readings in one spoken line, shared with the profile's daily-plan panel. */
export const readingsLine = (r: MemberReadings) => {
  const parts = [
    r.sleep_hours !== undefined && `sleep ${r.sleep_hours} h`,
    r.hrv_ms !== undefined && `HRV ${r.hrv_ms} ms`,
    r.resting_hr !== undefined && `resting heart rate ${r.resting_hr} bpm`,
    r.readiness !== undefined && `readiness ${r.readiness}%`,
  ].filter(Boolean) as string[];
  return `Your latest from ${r.source} (${format(new Date(r.at), 'MMM d')}): ${listOf(parts)}.`;
};

export type KeelReply = {
  text: string;
  action?: KeelAction;
  pending?: KeelPending | null;
  topic?: string;
  eventId?: string;
  productId?: string;
  asked?: string;
  declined?: boolean;
  /** false = not something the rules can answer; the caller may ask the AI model */
  handled: boolean;
};

export const PENDING_TTL_MS = 45000;
export const HELP_LINE = 'I can walk through today’s plan, your AM / Midday / PM packs, your calendar, labs, orders and the store. Try “open my regimen”, “add the midday pack”, “log the midday pack” or “how much is my cart”.';

const EMERGENCY = /\b(chest pain|trouble breathing|can'?t breathe|not breathing|fainted|fainting|passed out|overdose|suicid|seizure|stroke|unconscious)\b/;
const DECLINE = /\b(i'?d rather not|rather not say|i don'?t (want|know)|no thanks|not now|doesn'?t matter|leave (it|that)|prefer not|skip (that|this|the question))\b/;
const YES = /^\s*(yes|yeah|yep|yup|sure|ok(ay)?|please do|do it|go ahead|confirm|correct|that'?s right|sounds good|absolutely|add it|remove it)\b/;
const NO = /^\s*(no|nope|nah|don'?t|do not|cancel|never ?mind|forget it|stop|skip|not now|negative)\b/;
const QWORD = /\b(what|how|which|when|why|who|tell me|is there|are there|do i|does|did|have i|can i|should|would)\b/;
const CADENCES: Cadence[] = [30, 45, 60, 90];

const norm = (text: string) => ` ${String(text ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9$%./:' -]/g, ' ').replace(/\s+/g, ' ').trim()} `;
const say = (text: string, extra: Partial<KeelReply> = {}): KeelReply => ({ text, handled: true, ...extra });
const listOf = (items: string[]) => (items.length <= 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const shortName = (p: Product) => p.name.split(' (')[0];
const labelOf = (name: string) => name.replace(/^KEEL /, 'Keel ');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function slotOf(t: string): PackSlot | null {
  if (/\b(am|morning|breakfast)\b/.test(t)) return 'AM';
  if (/\b(midday|mid-day|noon|lunch|afternoon)\b/.test(t)) return 'Midday';
  if (/\b(pm|evening|night|bedtime|before bed)\b/.test(t)) return 'PM';
  return null;
}

const ALIASES: [RegExp, string][] = [
  [/\b(creatine)\b/, 'p6'], [/\b(magnesium|mag)\b/, 'p2'], [/\b(electrolytes?|hydration)\b/, 'p4'],
  [/\b(whey|protein|shake)\b/, 'p1'], [/\b(nootropic|focus stack|executive stack)\b/, 'p5'],
  [/\b(omega-?3|fish oil)\b/, 'supp-omega3-triglyceride'], [/\b(vitamin d|d3)\b/, 'supp-vit-d3-k2'],
  [/\b(vitamin c|ascorbic)\b/, 'supp-vit-c'], [/\b(b ?complex|methylated b|b-?12)\b/, 'supp-methyl-b'],
  [/\b(coq10|ubiquinol)\b/, 'supp-coq10-pqq'], [/\b(zinc)\b/, 'supp-zinc-copper'],
  [/\b(curcumin|turmeric)\b/, 'supp-curcumin-phytosome'], [/\b(bergamot)\b/, 'supp-citrus-bergamot'], [/\b(berberine)\b/, 'supp-berberine-phytosome'],
];

type Resolved = { product: Product; pack?: { slot: PackSlot; items: Product[]; product: Product } };

/** What a sentence refers to: a Keel pack when it names a time slot or says "pack", otherwise one catalog item. */
function resolveItem(state: KeelState, t: string): Resolved | null {
  const packs = packsFor(state.user).filter((p) => p.items.length);
  const slot = slotOf(t);
  const wantsPack = /\bpack\b/.test(t) || (!!slot && !/\b(bottle|unit|refill|separate|individual|loose)\b/.test(t));
  if (wantsPack) {
    const pack = packs.find((p) => p.slot === slot);
    if (pack) return { product: pack.product, pack };
    if (/\bpack\b/.test(t) && !slot) return null;
  }
  const alias = ALIASES.find(([re]) => re.test(t));
  const byName = state.catalog.find((p) => {
    const words = shortName(p).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w.length > 3);
    return words.length > 0 && words.every((w) => t.includes(` ${w}`));
  });
  const product = (alias && state.catalog.find((p) => p.id === alias[1])) || byName;
  return product ? { product } : null;
}

function cartSummary(lines: PriceLine[]): string {
  if (!lines.length) return 'Your cart is empty.';
  const price = priceCart(lines);
  const names = lines.map((l) => `${l.quantity} × ${labelOf(l.name)}`);
  const shipping = price.shipping ? `plus ${fmt(price.shipping)} sample shipping` : 'with free shipping';
  return `${listOf(names)} — ${fmt(price.subtotal)} ${shipping} and ${fmt(price.tax)} sample tax, ${fmt(price.total)} in total.`;
}

function clockOf(iso: string) {
  const d = new Date(iso);
  return clockWords(d.getHours(), d.getMinutes());
}

function eventsOn(user: UserProfile, day: Date): CalendarEvent[] {
  return (user.calendar ?? []).filter((e) => isSameDay(new Date(e.starts_at), day)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/** The agenda in time order with honest tense: what already passed is never called upcoming. */
function agenda(user: UserProfile, now: Date): string {
  const events = eventsOn(user, now);
  if (!events.length) return 'Nothing is on your calendar today.';
  const past = events.filter((e) => new Date(e.starts_at) < now);
  const ahead = events.filter((e) => new Date(e.starts_at) >= now);
  const label = (e: CalendarEvent) => `${clockOf(e.starts_at)} ${e.title}`;
  return [
    past.length ? `Earlier today: ${listOf(past.map(label))}.` : '',
    ahead.length ? `Still ahead: ${listOf(ahead.map(label))}.` : '',
  ].filter(Boolean).join(' ');
}

const NUMBER_WORDS: Record<string, number> = { two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** How many units a shopping sentence asks for: a number or a number word after the verb — never a price, a
 *  percentage, a day count, a clock time or a digit inside a product name such as Omega-3. */
function quantityOf(t: string): number {
  const plain = t.replace(/\$[\d.]+/g, '').replace(/\b\d+\s*(?:%|percent)\b/g, '').replace(/\b\d+\s*-?\s*days?\b/g, '').replace(/\b\d{1,2}:\d{2}\b/g, '');
  const digit = /\b(?:add|buy|get|order|put|include|take)\s+(?:(?:a|an|another|the|my)\s+)*(\d+)\b/i.exec(plain) ?? /\b(\d+)\s*(?:x|×|of|more)\b/i.exec(plain);
  if (digit) return Math.min(9, Math.max(1, Number(digit[1])));
  const word = /\b(two|three|four|five|six|seven|eight|nine|ten|couple)\b/i.exec(plain) ?? /\b(?:add|buy|get|order|put|include)\s+one\b/i.exec(plain);
  return word ? NUMBER_WORDS[word[1].toLowerCase()] ?? 1 : 1;
}

function loggedText(user: UserProfile): string {
  const daily = user.inventory.filter(p => scheduled(p) && !excludedProduct(user, p));
  const done = daily.filter((p) => user.completed?.includes(p.id));
  const left = daily.filter((p) => !user.completed?.includes(p.id));
  if (!daily.length) return 'Nothing is scheduled in your regimen yet.';
  const head = `${done.length} of ${daily.length} scheduled items logged (${Math.round((done.length / daily.length) * 100)}%).`;
  return left.length ? `${head} Still to take: ${listOf(left.map(shortName))}.` : `${head} Everything for today is logged.`;
}

function lastAssistant(state: KeelState): KeelTurn | undefined {
  return [...state.history].reverse().find((h) => h.role === 'assistant');
}

/**
 * The optional intake question: at most one per reply, never together with another question,
 * never on two turns in a row, each distinct question at most once, and never after a decline.
 */
function withQuestion(state: KeelState, reply: KeelReply): KeelReply {
  if (state.declined || reply.asked !== undefined || reply.pending) return reply;
  const last = state.history[state.history.length - 1];
  if (last?.role === 'assistant' && last.asked) return reply;
  const question = planFor(state.user).question;
  if (!question || state.history.some((h) => h.asked === question)) return reply;
  return { ...reply, text: `${reply.text} ${question} You can skip this.`, asked: question };
}

function explain(topic?: string): string {
  switch (topic) {
    case 'ride': return 'That comes from the sample trend: HRV and sleep are below your usual, so the plan swaps hard intervals for an easy session. Source: the wearable sample readings.';
    case 'lunch': return 'A meeting in the middle of lunch is what triggers the reminder — your midday pack is scheduled with a meal.';
    case 'buy': return 'That comes from the stock on hand, what is already in your cart and your recent simulated orders — never from a guess.';
    case 'labs': return 'Those are the values entered as your sample panel. Whether they are in range depends on the lab’s reference interval, so review them with your clinician.';
    case 'goal': return 'Your goal is what the day’s focus, the reminders and the store ranking are based on.';
    default: return 'Tell me which part you’d like explained — today’s plan, your ride, a pack, an order or a lab value.';
  }
}

function goalFrom(t: string): string | null {
  const table: [RegExp, string][] = [
    [/\b(sleep|rest|wind-down)\b/, 'Sleep Optimization'],
    [/\b(longevity|biomarker|live longer|health ?span)\b/, 'Longevity & Biomarker Optimization'],
    [/\b(cognitive|brain|memory|mental|concentration)\b/, 'Cognitive Enhancement'],   // not "focus": "what should I focus on" names no goal
    [/\b(fat loss|weight|body composition|lean)\b/, 'Fat Loss & Body Composition'],
    [/\b(strength|muscle|hypertrophy|power|mass)\b/, 'Muscle Growth & Strength'],
    [/\b(joint|tendon|injury)\b/, 'Joint & Tendon Recovery'],
    [/\b(energy|mitochondr|fatigue|stamina)\b/, 'Energy & Mitochondria'],
  ];
  return GOAL_OPTIONS.find((g) => t.includes(` ${g.toLowerCase()}`)) ?? table.find(([re]) => re.test(t))?.[1] ?? null;
}

function deviceFrom(t: string): NonNullable<UserProfile['device']> | null {
  const off = /\b(turn|switch|toggle|take) (it |them )?(off|on)\b/.test(t) || /\b(disconnect|stop (showing|using)|hide|remove)\b/.test(t);
  if (off && /\b(wearable|device|ring|band|whoop|oura|preview|readings|it|them)\b/.test(t) && !/\b(turn|switch) .*\bon\b/.test(t)) return 'Off';
  if (/\bwhoop\b/.test(t)) return 'WHOOP';
  if (/\boura\b/.test(t)) return 'Oura Ring';
  return null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_PHRASE = /\b(?:on\s+)?(?:today|tonight|tomorrow|this (?:morning|afternoon|evening)|next (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?:st|nd|rd|th)?|the \d{1,2}(?:st|nd|rd|th))\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Which day a sentence points at, as an offset from today; null when it names no day. */
function dayOffset(t: string, now: Date): number | null {
  if (/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i.test(t)) return 0;
  if (/\btomorrow\b/i.test(t)) return 1;
  const weekday = /\b(next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(t);
  if (weekday) {
    const ahead = (WEEKDAYS.indexOf(weekday[2].toLowerCase()) - now.getDay() + 7) % 7;
    return weekday[1] && ahead === 0 ? 7 : ahead;
  }
  const month = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/i.exec(t);
  const ordinal = /\bthe (\d{1,2})(?:st|nd|rd|th)\b/i.exec(t);
  if (month || ordinal) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let date = month
      ? new Date(now.getFullYear(), MONTHS.indexOf(month[1].toLowerCase()), Number(month[2]))
      : new Date(now.getFullYear(), now.getMonth(), Number(ordinal![1]));
    if (Number.isNaN(date.getTime()) || date.getDate() !== Number(month ? month[2] : ordinal![1])) return null;
    if (date < today) {
      date = month
        ? new Date(date.getFullYear() + 1, date.getMonth(), date.getDate())      // that date has passed this year
        : new Date(date.getFullYear(), date.getMonth() + 1, date.getDate());      // that day of the month has passed
    }
    return Math.round((date.getTime() - today.getTime()) / 86_400_000);
  }
  return null;
}

/** "today" / "tomorrow" / the weekday and date of any further day. */
function dayLabel(day: Date, now: Date): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const offset = Math.round((startOf(day) - startOf(now)) / 86_400_000);
  return offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : format(day, 'EEEE, MMM d');
}

// The words in front of a new event's name: "add", an article, the kind of event (only when a name follows), "called".
const EVENT_KINDS = 'meeting|event|task|appointment|reminder|session|workout|ride|run|class|check-?in';
const EVENT_HEAD = new RegExp(`^\\s*(?:please\\s+)?(?:can you\\s+|could you\\s+)?(?:add|create|schedule|put|block|set up|make|new)\\s+(?:(?:a|an|the|my|new|another)\\s+)?(?:(?:${EVENT_KINDS})(?!\\s+(?:with|for|to|at)\\b)\\s+(?=\\S))?(?:(?:called|named|titled)\\s+)?`, 'i');
const EVENT_LEAD = new RegExp(`^(?:(?:a|an|the|my)\\s+)?(?:(?:${EVENT_KINDS})(?!\\s+(?:with|for|to|at)\\b)\\s+(?=\\S))?(?:(?:called|named|titled)\\s+)?`, 'i');
const TAIL_DAY = new RegExp(`\\s+${DAY_PHRASE.source}\\s*$`, 'i');

function parseEvent(t: string, now: Date): Pick<CalendarEvent, 'title' | 'starts_at' | 'kind'> | null {
  const s = ` ${t.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()} `;
  // "at 3", "at 15:30", "3 p.m.", "3:30pm", "noon" — a bare number needs "at", "for" or an a.m./p.m. marker
  const time = /\b(?:at|for|@)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i.exec(s)
    ?? /\b(?:at|for|@)\s*(noon|midnight)\b/i.exec(s)
    ?? /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(s)
    ?? /\b(noon|midnight)\b/i.exec(s);
  if (!time) return null;
  const named = /^no|^mid/.test(time[1]) ? time[1].toLowerCase() : '';
  let hour = named === 'noon' ? 12 : named === 'midnight' ? 0 : Number(time[1]);
  const minute = named ? 0 : Number(time[2] ?? 0);
  const marker = (time[3] ?? '').toLowerCase();
  if (minute > 59 || hour > 23) return null;
  if (/^p/.test(marker) && hour < 12) hour += 12;           // 3 p.m.
  if (/^a/.test(marker) && hour === 12) hour = 0;           // 12 a.m.
  if (!marker && hour >= 1 && hour <= 7) hour += 12;        // "at 3" means the afternoon
  const at = addDays(new Date(now), dayOffset(t, now) ?? 0);
  at.setHours(hour, minute, 0, 0);
  // The name is what precedes the time ("a meeting called Demo Sync at 3"), else what follows it ("at 3 p.m. called Demo Sync").
  const clean = (part: string) => part.replace(TAIL_DAY, '').replace(/^[\s.,;:]+/, '').replace(EVENT_HEAD, '').replace(EVENT_LEAD, '').replace(/^\s*(?:called|named|titled)\s+/i, '').replace(/[.?!]+$/, '').replace(/^['"]|['"]$/g, '').replace(/\s+/g, ' ').trim();
  const headTitle = clean(s.slice(0, time.index));
  const tailTitle = clean(s.slice(time.index + time[0].length));
  const bareKind = new RegExp(`^(?:${EVENT_KINDS})$`, "i").test(headTitle);
  const title = (!bareKind && headTitle) || tailTitle || headTitle;
  const kind: CalendarEvent['kind'] = /\b(ride|run|workout|training|gym|swim|session)\b/i.test(t) ? 'training'
    : /\b(appointment|visit|clinic|dentist|telehealth)\b/i.test(t) ? 'appointment'
      : /\b(meeting|call|sync|stand-?up|review|interview|presentation|lunch|dinner)\b/i.test(t) ? 'meeting' : 'personal';
  const name = title.charAt(0).toUpperCase() + title.slice(1).slice(0, 79);
  return { title: name || (kind === 'training' ? 'Training session' : kind === 'appointment' ? 'Appointment' : 'New event'), starts_at: at.toISOString(), kind };
}

/** The event a sentence points at: by clock time ("the 12:30 meeting", "noon") or by name — on the day the
 *  sentence names; with no day named, today first and then later events in time order. */
function findEvent(user: UserProfile, now: Date, t: string): CalendarEvent | undefined {
  const named = dayOffset(t, now);
  const pool = named === null
    ? [...eventsOn(user, now), ...(user.calendar ?? []).filter((e) => new Date(e.starts_at) >= startOfDay(addDays(now, 1))).sort((a, b) => a.starts_at.localeCompare(b.starts_at))]
    : eventsOn(user, addDays(now, named));
  if (/\bnoon\b/i.test(t)) {
    const noon = pool.find((e) => new Date(e.starts_at).getHours() === 12);
    if (noon) return noon;
  }
  const time = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i.exec(t);
  if (time) {
    const byTime = pool.find((e) => {
      const d = new Date(e.starts_at);
      return d.getHours() % 12 === Number(time[1]) % 12 && (!time[2] || d.getMinutes() === Number(time[2]));
    });
    if (byTime) return byTime;
  }
  return pool.find((e) => t.includes(` ${e.title.toLowerCase()}`));
}

/** What a given day holds, in time order (no tense: used for tomorrow and later days). */
function agendaOn(user: UserProfile, day: Date): string {
  const events = eventsOn(user, day);
  return events.length ? listOf(events.map((e) => `${clockOf(e.starts_at)} ${e.title}`)) : 'nothing';
}

export function respond(text: string, state: KeelState): KeelReply {
  const t = norm(text);
  const { now, user } = state;
  if (!t.trim()) return say('');
  const last = lastAssistant(state);
  const confirm = (action: KeelAction, label: string, done: string): KeelPending =>
    ({ kind: 'confirm', action, label, done, expiresAt: now.getTime() + PENDING_TTL_MS });

  // 0. Safety first, in every mode and before anything else.
  if (EMERGENCY.test(t)) {
    return say('If this is an emergency, call 911 or your local emergency number now. I can only share general wellness information.');
  }

  // 1. A confirmation is waiting: yes executes, no cancels, anything else starts a new request.
  const pending = state.pending && state.pending.expiresAt > now.getTime() ? state.pending : null;
  if (pending?.kind === 'confirm') {
    if (YES.test(t)) return say(pending.done, { action: pending.action, pending: null });
    if (NO.test(t)) return say('Okay — nothing changed.', { pending: null });
  } else if (pending?.kind === 'choose') {
    if (NO.test(t) || DECLINE.test(t)) return say('No problem — I’ll leave your goal as it is.', { pending: null });
    // A choice is a short, plain answer: "sleep", "2", "the second one". A sentence that merely contains
    // the word is not one — asked which goal to focus on, "how did I sleep last night?" saved a goal.
    const words = t.trim().split(/\s+/);
    const plain = !/\?/.test(String(text ?? '')) && !/\b(what|how|which|why|should|could|would|can|do|does|did|is|are|was|were|am|i|my|me)\b/.test(t) && words.length <= 4;
    const rest = t.trim().replace(/^(option |the |choose |pick )/, '').replace(/ one$/, '');
    let pick: typeof pending.options[number] | undefined;
    // "2", "second", "the second one" — the whole message, so a number inside a sentence is not an ordinal
    const ordinal = plain ? /^\s*(1|2|3|one|two|three|first|second|third)\s*$/.exec(rest) : null;
    if (ordinal) pick = pending.options[Number(({ one: 1, first: 1, two: 2, second: 2, three: 3, third: 3 } as Record<string, number>)[ordinal[1]] ?? ordinal[1]) - 1];
    else if (plain) pick = pending.options.find((o) => { const label = o.label.toLowerCase(); const first = label.split(' ')[0]; return rest === first || rest === label || rest.startsWith(first + ' ') || rest.startsWith(label + ' '); });
    // anything else is a new request: it is answered below, and the open choice simply lapses
    if (pick) return say(pick.done, { action: pick.action, pending: null, topic: 'goal' });
  }

  // 2. Small talk and identity never reach a model.
  if (/^\s*(stop|cancel|never ?mind|forget it|quiet|be quiet|shh|that'?s all|that'?s enough|go to sleep|pause)\s*$/.test(t)) return say('Okay, I stopped.', { pending: null });
  if (/\b(who|what) are you\b|\bare you (a )?(real|human|robot|ai|bot)\b/.test(t)) {
    return say('I’m Keel, an AI wellness assistant inside this platform. I share general information and keep track of your plan — a licensed clinician makes every medical decision.');
  }
  if (/\bwhat can (you|i) (do|ask|say)|how (do|can) (i|you) (use|help)|^\s*(help|commands?)\s*$/.test(t)) return say(HELP_LINE);
  if (/^\s*(thanks|thank you|thx|cool|great|nice|perfect|awesome|got it|makes sense)\b/.test(t)) return say('You’re welcome.');
  if (/^\s*(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t) && t.length < 26) {
    return withQuestion(state, say(`Hi ${user.name.split(' ')[0]}. ${agenda(user, now)} What would you like to check?`, { topic: 'day' }));
  }

  // 3. Declining the optional question ends it for the session.
  if (DECLINE.test(t) && last?.asked) return say('No problem — I’ll leave that blank.', { declined: true, pending: null });

  // 4. Follow-ups resolve against the previous turn and the real calendar.
  const bareWhy = /^\s*(why|why is that|why so|how come|explain)( that)?\s*$/.test(t);
  if (bareWhy || (/^\s*why\b/.test(t) && t.length < 44 && !/(ride|session|workout|train|easy|lunch|noon|pack|buy|lab|blood|dna|order|cart|hrv|sleep|goal|price|cost)/.test(t))) {
    return say(explain(last?.topic), { topic: last?.topic });
  }
  const namedDay = dayOffset(t, now);
  if (namedDay !== null && /\bwhat(?:'s| is)? (?:about|on|planned for)\b|\b(?:tomorrow|tonight|today|\w+day)'?s (?:plan|calendar|agenda|schedule)\b|\banything (?:on|scheduled|planned)\b/.test(t)) {
    const day = addDays(now, namedDay);
    const list = agendaOn(user, day);
    return say(namedDay === 0 ? agenda(user, now) : list === 'nothing' ? `Nothing is on your calendar ${dayLabel(day, now)}.` : `${cap(dayLabel(day, now))}: ${list}.`, { topic: 'day' });
  }
  if (/\b(say that again|repeat( that)?|come again|one more time)\b/.test(t) && last) return say(last.text);

  // 5. Voice never completes a purchase.
  if (/\b(check ?out|place (the |my |an )?order|buy it now|complete (the |my )?order|pay( now)? for it|purchase now|order it now)\b/.test(t)) {
    return say(`Checkout needs the on-screen confirmation, so nothing is ordered by voice. ${cartSummary(state.cart)} Open the cart to review and confirm — this store is a simulation and never charges.`,
      { action: { type: 'navigate', tab: 'cart', incidental: true }, topic: 'cart' });
  }

  const asking = QWORD.test(t);
  const go = /\b(open|go to|take me to|navigate to|bring up|show me|show|view)\b/.test(t) && !asking;

  // 10c. "Build my packs" — the questionnaire → packs engine, drafted from this profile.
  const wantsPacks = /\b(?:build|generate|create|draft|make)(?: my| the| some)?(?: sample)?(?: supplement|ingredient)?\s*packs?\b/.test(t)
    || /packs? from my (?:profile|answers|intake)/.test(t);
  if (wantsPacks) {
    if (user.inventory.some(isSamplePouch)) {
      return say('Your sample packs are already on your regimen — they were built from your profile. They show as a 30-day supply, and I will flag a refill when they run low.', { topic: 'packs' });
    }
    const plan = buildProfilePlan(user);
    const eligible = plan.packs.filter(p => p.ingredients.length);
    const summary = eligible.map(p => `${p.slot}: ${p.ingredients.slice(0, 3).map(i => i.name.split(' (')[0]).join(', ')}…`).join(' · ');
    return say(`Drafted from your profile — ${summary} Training: ${plan.training} Beyond the packs: ${plan.beyond.map(b => b.product.name).join(', ') || 'none'}. These are SAMPLES (five ingredients each, no doses) until we connect the formulary. Add the packs and picks to your cart?`, {
      pending: confirm({ type: 'add-products', products: [...eligible.map(p => p.product), ...plan.beyond.map(b => b.product)] },
        'your sample packs and store picks',
        'Added — your sample packs and eligible picks are in the cart. Checkout is simulated: nothing ships, and the packs go to your regimen with reminders and a 30-day refill countdown.'),
      topic: 'packs',
    });
  }

  // 6. Navigation — read-only, executed immediately, with the real state read back.
  if (/\b(go back|back to|previous (page|tab|screen))\b/.test(t)) {
    const tab: KeelTab | null = /\bprofile\b/.test(t) ? 'profile' : /\bregimen|supplements\b/.test(t) ? 'supplements' : null;
    return say(tab ? `Back to your ${tab === 'profile' ? 'profile' : 'regimen'}.` : 'Going back.', { action: tab ? { type: 'navigate', tab } : { type: 'go-back' } });
  }
  if (/^\s*(my |the )?cart\s*$/.test(t) || /\b(show|open|view|what'?s in|what is in|how much is|how much for) (my |the )?cart\b/.test(t)) {
    return say(cartSummary(state.cart), { action: { type: 'navigate', tab: 'cart', incidental: true }, topic: 'cart' });
  }
  if (/\b(how much (have|did) i (spent|spend)|total spending|spend so far|how much.*spent)\b/.test(t)) {
    const orders = state.orders ?? [];
    const total = fmt(orders.reduce((sum, o) => sum + toCents(o.total), 0));
    return say(orders.length ? `Total simulated spending: ${total} across ${orders.length} order${orders.length === 1 ? '' : 's'}. The latest was ${orders[0].order_number} at ${fmt(toCents(orders[0].total))}.`
      : 'No simulated orders yet, so nothing has been spent.', { topic: 'orders' });
  }
  if (/\b((last|latest|recent|past|my|previous) orders?|orders? (last|most recently)|order history|what (did|do) i order|last (thing )?i (ordered|bought)|my (last|latest) (purchase|receipt)|recent purchases?)\b/.test(t) && (go || asking)) {
    const orders = state.orders ?? [];
    const latest = orders[0];
    const read = latest ? `Your latest simulated order is ${latest.order_number}: ${latest.items.map((i) => `${i.quantity} × ${labelOf(i.name)}`).join(', ')} — ${fmt(toCents(latest.total))}.`
      : 'No simulated orders yet — a completed checkout will appear here.';
    return say(`${read} Total simulated spending: ${fmt(orders.reduce((sum, o) => sum + toCents(o.total), 0))} across ${orders.length} orders.`,
      { action: { type: 'navigate', tab: 'profile', anchor: 'orders', incidental: true }, topic: 'orders' });
  }
  const navMatch: [RegExp, KeelTab, string, 'daily-plan' | 'calendar' | 'orders' | undefined][] = [
    [/\b(regimen|supplements?|my packs?|routine|stack)\b/, 'supplements', 'your regimen', undefined],
    [/\b(store|shop(?:ping)?|marketplace|browse|products|catalog)\b/, 'marketplace', 'the store', undefined],
    [/\b(privacy|consent|data settings|permissions)\b/, 'consent', 'Privacy & Consent', undefined],
    [/\b(calendar|agenda)\b/, 'profile', 'your calendar', 'calendar'],
    [/\b(today'?s plan|my day|today|daily plan|profile|dashboard|home)\b/, 'profile', 'today’s plan', 'daily-plan'],
    [/\b(research|library|evidence)\b/, 'research', 'the research base', undefined],
    [/\b(quick assist|command center)\b/, 'command', 'Quick Assist', undefined],
    [/\b(community|peer network|peers)\b/, 'community', 'the peer network', undefined],
  ];
  const nav = navMatch.find(([re]) => re.test(t));
  if (nav && (go || !asking)) {
    const [, tab, label, anchor] = nav;
    const extra = tab === 'supplements' ? ` ${loggedText(user)}` : tab === 'profile' ? ` ${agenda(user, now)}` : '';
    return withQuestion(state, say(`Opened ${label}.${extra}`, { action: { type: 'navigate', tab, anchor }, topic: anchor === 'daily-plan' ? 'day' : undefined }));
  }

  // 7. Calendar edits and hypotheticals.
  const hypothetical = /\bwhat (would|if)|if i (skip|miss|remove|delete|cancel|move)\b/.test(t);
  const wantsRemove = /\b(remove|delete|cancel|clear|take off|drop)\b/.test(t);
  const wantsAddEvent = /\b(add|create|schedule|put|block|set up|new)\b/.test(t);
  const event = findEvent(user, now, t);
  if (hypothetical && (event || /\blunch\b|noon/.test(t))) {
    const target = event ?? eventsOn(user, now).find((e) => e.kind === 'meeting' && new Date(e.starts_at).getHours() === 12);
    if (!target) return say('That event isn’t on today’s calendar, so nothing would change.');
    const before = planFor(user).advice.split('. ').filter(Boolean);
    const after = planFor({ ...user, calendar: (user.calendar ?? []).filter((e) => e.id !== target.id) }).advice;
    const gone = before.filter((s) => !after.includes(s));
    return say(`If you skipped ${target.title} at ${clockOf(target.starts_at)}, nothing else on your calendar moves. ${gone.length ? `This reminder would go away: “${gone.join(' ')}”.` : 'The rest of today’s plan stays the same.'} I haven’t changed anything — say “remove ${target.title.toLowerCase()}” if you want it deleted.`,
      { topic: 'lunch', eventId: target.id });
  }
  const calendarEdit = !/\b(subscription|auto-?delivery|cart|pack|order|goal|device|reading|lab)\b/.test(t);
  if (wantsRemove && calendarEdit && (event || /\b(meeting|event|task|appointment|call|calendar)\b/.test(t))) {
    if (!event) return say('Which event? Tell me its time or name, for example “remove the 12:30 meeting”.');
    const day = new Date(event.starts_at);
    const today = isSameDay(day, now);
    const when = `${clockOf(event.starts_at)} ${today ? 'today' : dayLabel(day, now)}`;
    const rest = { ...user, calendar: (user.calendar ?? []).filter((e) => e.id !== event.id) };
    return say(`Remove ${event.title} at ${when}?`, {
      pending: confirm({ type: 'remove-event', eventId: event.id }, `remove ${event.title}`, today ? `Removed ${event.title}. ${agenda(rest, now)}` : `Removed ${event.title} ${dayLabel(day, now)}.`),
      eventId: event.id, topic: 'calendar',
    });
  }
  const pointsAtTime = /\b(?:at|for|@)\s*\d|\d\s*[ap]\.?m\.?\b(?!\s+pack)|\bnoon\b|\bmidnight\b/.test(t) || dayOffset(t, now) !== null;
  if (wantsAddEvent && calendarEdit && (/\b(meeting|event|task|appointment|reminder|calendar|call|ride|session|workout|flight|trip|lunch|dinner|class)\b/.test(t) || pointsAtTime)) {
    const parsed = parseEvent(text, now);
    if (!parsed) return say('What time? For example, “add a meeting called vendor call at 3 p.m.”.');
    const when = `${clockOf(parsed.starts_at)} ${dayLabel(new Date(parsed.starts_at), now)}`;
    return say(`Add “${parsed.title}” at ${when}?`, {
      pending: confirm({ type: 'add-event', event: { ...parsed, location: null, id: crypto.randomUUID() } }, `add ${parsed.title}`, `Added ${parsed.title} at ${when}.`),
      topic: 'calendar',
    });
  }

  // 8. Subscriptions (simulated auto-delivery).
  const subVerb = /\b(pause|resume|unpause|skip|cancel|change|update|stop|start|set)\b/.exec(t)?.[1];
  if (subVerb && (/\b(subscription|auto-?delivery|auto ?ship|recurring|deliver(y|ies)|cadence)\b/.test(t) || /\bmy (am|midday|pm)\b/.test(t))) {
    const active = state.subscriptions.filter((s) => s.status !== 'cancelled');
    const slot = slotOf(t);
    const sub = slot ? active.find((s) => packSlotOf(s.product_id ?? '') === slot) : active.length === 1 ? active[0] : state.subscriptions.find((s) => packSlotOf(s.product_id ?? '') === slot);
    if (!sub) return say('You have no matching auto-delivery set up. Auto-delivery starts from the cart when you choose a delivery cadence.');
    const name = packSlotOf(sub.product_id ?? '') ? `your ${packSlotOf(sub.product_id ?? '')!.toLowerCase()} auto-delivery` : 'this auto-delivery';
    const patch = (p: Partial<SubscriptionRow>, label: string, done: string) => say(`${cap(label)}?`, {
      pending: confirm({ type: 'set-subscription', subscriptionId: sub.id, patch: p }, label, done), topic: 'subscription',
    });
    const next = parseISO(sub.next_delivery);
    if (subVerb === 'pause') return sub.status === 'paused' ? say(`${cap(name)} is already paused.`)
      : patch({ status: 'paused' }, `pause ${name}`, `Paused ${name}. No further simulated deliveries until you resume.`);
    if (subVerb === 'resume' || subVerb === 'unpause' || subVerb === 'start') return sub.status === 'active' ? say(`${cap(name)} is already active.`)
      : patch({ status: 'active' }, `resume ${name}`, `Resumed ${name}. Next simulated delivery: ${format(next, 'MMM d')}.`);
    if (subVerb === 'skip') {
      const moved = addDays(next, sub.cadence_days);
      return patch({ next_delivery: format(moved, 'yyyy-MM-dd') }, `skip the next delivery of ${name}, moving it from ${format(next, 'MMM d')} to ${format(moved, 'MMM d')}`,
        `Skipped. Your next simulated delivery moves from ${format(next, 'MMM d')} to ${format(moved, 'MMM d')}. Later deliveries keep the ${sub.cadence_days}-day cadence.`);
    }
    const cadence = /\b(\d{2,3})[ -]?day/.exec(t);
    if (cadence) {
      const days = Number(cadence[1]) as Cadence;
      if (!CADENCES.includes(days)) return say('Cadence can be 30, 45, 60 or 90 days.');
      return patch({ cadence_days: days }, `change ${name} from every ${sub.cadence_days} days to every ${days} days`,
        `Cadence changed to every ${days} days. The delivery on ${format(next, 'MMM d')} is unaffected; the cycles after it follow the new cadence.`);
    }
    if (subVerb === 'cancel' || subVerb === 'stop') return patch({ status: 'cancelled' }, `cancel ${name}`, `Cancelled ${name}. No further simulated deliveries.`);
    return say(`For ${name} you can pause, resume, skip the next delivery, change the cadence to 30, 45, 60 or 90 days, or cancel.`);
  }

  // 9. Device source (WHOOP / Oura sample preview) — a view setting of the fictional demo, applied at
  // once and read back. A member has no sample to preview: their readings come from a real link.
  const device = user.demo ? deviceFrom(t) : null;
  if (device) {
    return say(device === 'Off' ? 'Wearable preview is off. I won’t use device readings until you select a source.'
      : `Using the ${device} sample from now on. ${planFor({ ...user, device }).readings}.`, { action: { type: 'set-device', device }, topic: 'readings' });
  }

  // 10. Goals — including a goal given in answer to Keel's own question.
  const goal = goalFrom(t);
  // a question ("what should I focus on?") asks for guidance; only an imperative (or an answer to our
  // own question) may save anything. norm() lowercases and pads, so no anchor: a question anywhere in
  // the sentence means guidance, never a goal change — even right after Keel asked something, because
  // a question is not an answer to it.
  const isQuestion = /\b(what|how|which|should|why)\b/.test(t);
  // only Keel's goal question may be answered with a goal; a reply after "any allergies?" is not one
  const askedGoal = last?.asked === 'Which goal would you like to focus on?';
  const goalIntent = (!isQuestion && /\b(goal|goals|focus|priority|priorities|want to|i'?d like to|aim|work toward|work on|improve)\b/.test(t))
    || (!!goal && !isQuestion && askedGoal) || (!!goal && !isQuestion && last?.topic === 'goal' && t.split(' ').length <= 5);
  if (goal && goalIntent) {
    const advice = planFor({ ...user, goals: [goal] }).advice;
    if (user.goals?.includes(goal)) return say(`${goal} is already your goal. ${advice}`, { topic: 'goal' });
    const done = `Goal saved: ${goal}. ${advice} You can change it any time in Profile.`;
    // answering our own question is already an explicit choice — no second confirmation needed
    if (last?.asked || state.pending?.kind === 'choose') return say(done, { action: { type: 'set-goal', goal }, pending: null, topic: 'goal' });
    return say(`Set your goal to ${goal}? This updates your daily plan and the store ranking.`, {
      pending: confirm({ type: 'set-goal', goal }, `set goal ${goal}`, done), topic: 'goal',
    });
  }
  if (/\b(goal|goals|focus on|priority|priorities)\b/.test(t) && asking) {
    const goals = user.goals ?? [];
    if (!goals.length) {
      const done = (g: string) => `Goal saved: ${g}. ${planFor({ ...user, goals: [g] }).advice}`;
      return say('No goal is set yet. Which would you like to focus on?', {
        pending: { kind: 'choose', expiresAt: now.getTime() + PENDING_TTL_MS,
          options: ['Sleep Optimization', 'Longevity & Biomarker Optimization', 'Cognitive Enhancement'].map((g) => ({ label: g, action: { type: 'set-goal', goal: g }, done: done(g) })) },
        topic: 'goal',
      });
    }
    // a direct recall ("what is my goal?") is answered here; a guidance question ("what should I
    // focus on this month?") is open-ended — the member's coach answers it with the full profile
    const direct = /\bwhat (is|are) (my|the) goals?\b|\bmy goals?\b/.test(t);
    if (!direct) return { text: '', handled: false, topic: 'goal' };
    return say(`Your goal${goals.length > 1 ? 's are' : ' is'} ${listOf(goals.map((g) => g.toLowerCase()))}. Tell me a new goal any time to change ${goals.length > 1 ? 'them' : 'it'}.`, { topic: 'goal' });
  }

  // 10b. Profile facts the visitor gives about themselves — by voice or typed, same path.
  // "My age is 19 and my sport is 400 meter sprint", "set my sport to …", "my name is …",
  // "I am a 400 meter sprinter". A fact that cannot be parsed still gets an invite with examples.
  const profileCue = /\b(my name is|call me|set my name to|my age|set my age to|my sport|set my sport to|my discipline is|i (?:play|run|do|compete in|train for)|i train|my training|work ?out)\b/.test(t)
    || /\bi ?(?:am|'m) (?:\d{1,3}(?: years(?: old)?)?|an? (?:[a-z]+|\d+))\b/.test(t);
  const recallProfile = /\bwhat (?:is|are) my (?:name|age|sport|discipline)|my (?:name|age|sport|discipline)\b(?![^.]{0,20}\b(?:is|:)\s*\S)/.test(t);
  if (profileCue && !/^\s*(what|which|how|why)\b/.test(t)) {
    const facts: { name?: string; age?: number; sport?: string; weeklyHours?: number } = {};
    const nameM = /\b(?:my name is|call me|set my name to)\s+([a-z][a-z' -]{1,38})(?=\s*(?:,|;| and | and\b|\.|$))/.exec(t);
    if (nameM) facts.name = nameM[1].trim().replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const ageM = /\b(?:my age is|set my age to|i (?:am|i'm))\s*(\d{1,3})(?:\s+(?:years?|yrs?)(?:\s*old)?)?(?=\s*(?:,|;| and | and\b|\.|$)|$)/.exec(t);
    if (ageM) { const age = Number(ageM[1]); if (age >= 5 && age <= 100) facts.age = age; }
    const sportM = /\b(?:my sport is|set my sport to|my discipline is|i (?:play|run|do|compete in|train for)|i (?:am|i'm) an?)\s+([a-z0-9][a-z0-9 ,.()\/&-]{1,58}?)(?=\s*(?:,|;| and | and\b|\.|$)|$)/.exec(t);
    if (sportM) {
      const sport = sportM[1].trim().replace(/\s+/g, ' ')
        .replace(/\s*\b(?:chasing|aiming|trying|hoping|looking|hoping to|and i)\b.*$/, '')
        .replace(/\s+\bon (?:weekends?|weekdays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?)$/i, '')
        .replace(/\b(a|an|the) /i, '').replace(/[.,]$/, '').trim();
      if (sport.length >= 2 && !/^\d+$/.test(sport)) facts.sport = sport;
    }
    const hoursM = /\b(?:i train|training|work ?out(?:ing)?|i exercise)\b[^.]{0,30}?(\d{1,2})\s*(?:hours|hrs|h)\b/.exec(t);
    if (hoursM) { const h = Number(hoursM[1]); if (h >= 1 && h <= 40) facts.weeklyHours = h; }
    if (!Object.keys(facts).length) {
      return say('I did not catch that. Try “my age is 19”, “my sport is 400 meter sprint”, “I train 12 hours a week”, or “my name is John”.', { topic: 'profile' });
    }
    if (Object.keys(facts).length) {
      const savedSport = user.baselineDiagnostics?.sportsProfile?.primaryDiscipline;
      const savedAge = user.baselineDiagnostics?.demographics?.age ?? (user.demo ? user.age : undefined);
      const changed = (facts.name !== undefined && facts.name.toLowerCase() !== user.name.toLowerCase())
        || (facts.age !== undefined && facts.age !== savedAge)
        || (facts.sport !== undefined && facts.sport.toLowerCase() !== (savedSport ?? '').toLowerCase())
        || (facts.weeklyHours !== undefined && facts.weeklyHours !== user.baselineDiagnostics?.sportsProfile?.weeklyHours);
      const pretty = (f: typeof facts) => [
        f.name !== undefined ? `name ${f.name}` : null,
        f.age !== undefined ? `age ${f.age}` : null,
        f.sport !== undefined ? `sport “${f.sport}”` : null,
        f.weeklyHours !== undefined ? `${f.weeklyHours} training hours a week` : null,
      ].filter(Boolean).join(' and ');
      if (!changed) return say(`That is already on your profile — ${pretty({ age: savedAge, sport: savedSport }).replace('null', 'unknown')}.`, { topic: 'profile' });
      const nudge = user.inventory.some(isSamplePouch) ? '' : ' Say “build my packs” and I’ll draft AM / Midday / PM from it.';
      return say(`Got it — ${pretty(facts)}. Save that to your profile?`, {
        pending: confirm({ type: 'set-profile', ...facts }, pretty(facts), `Saved. Your profile now carries ${pretty(facts)} — your plan and the store ranking follow.${nudge}`),
        topic: 'profile',
      });
    }
  }
  if (recallProfile) {
    const sport = user.baselineDiagnostics?.sportsProfile?.primaryDiscipline;
    const age = user.baselineDiagnostics?.demographics?.age ?? (user.demo ? user.age : undefined);
    if (/\bname\b/.test(t)) return say(`You told me to call you ${user.name}.`, { topic: 'profile' });
    if (/\bage\b/.test(t)) return say(age ? `Your profile says age ${age}.` : 'Your age is not on your profile yet — tell me, for example “my age is 19”.', { topic: 'profile' });
    return say(sport ? `Your sport on file is ${sport}.` : 'Your sport is not on your profile yet — tell me, for example “my sport is 400 meter sprint”.', { topic: 'profile' });
  }

  // 11. The regimen: what is scheduled, what was logged, logging by voice.
  const item = resolveItem(state, t);
  const wantsLog = /\b(log|mark|i took|i'?ve taken|i have taken|took|checked off|check off|done with|completed)\b/.test(t);
  const wantsUnlog = /\b(unlog|undo|un-?check|not taken|didn'?t take|remove (the )?log)\b/.test(t);
  if ((wantsLog || wantsUnlog) && item) {
    const ids = item.pack ? item.pack.items.map((p) => p.id) : [item.product.id];
    const label = item.pack ? `the ${item.pack.slot} pack (${listOf(item.pack.items.map(shortName))})` : shortName(item.product);
    if (excludedProduct(user, item.product) || !ids.every((id) => scheduled(user.inventory.find((p) => p.id === id) ?? item.product))) {
      return say(`${cap(label)} isn’t on your daily schedule, so there is nothing to log.`);
    }
    if (wantsUnlog) {
      if (!ids.some((id) => user.completed?.includes(id))) return say(`${cap(label)} isn’t logged.`);
      const after = { ...user, completed: (user.completed ?? []).filter((id) => !ids.includes(id)) };
      return say(`Remove ${label} from today’s log?`, {
        pending: confirm({ type: 'log', productIds: ids, done: false }, `unlog ${label}`, `Removed ${label} from today’s log. ${loggedText(after)}`),
        productId: item.product.id, topic: 'logged',
      });
    }
    if (ids.every((id) => user.completed?.includes(id))) return say(`${cap(label)} is already logged. ${loggedText(user)}`, { topic: 'logged', productId: item.product.id });
    const after = { ...user, completed: [...(user.completed ?? []), ...ids] };
    return say(`Log ${label} as taken today?`, {
      pending: confirm({ type: 'log', productIds: ids, done: true }, `log ${label}`, `Logged ${label}. ${loggedText(after)}`),
      productId: item.product.id, topic: 'logged',
    });
  }
  if (/\b(did i (log|take)|have i (logged|taken)|what have i (already |so far )?(logged|taken)|what have i done|what'?s left|what is left|what do i still|still (need|have) to take|logged today|already logged|adherence|my progress|how am i doing)\b/.test(t)) {
    return say(loggedText(user), { topic: 'logged' });
  }

  // 12. Cart mutations always confirm the exact item, quantity, price and recurrence first.
  if (/\b(clear|empty|remove everything from|delete)\b.*\bcart\b/.test(t)) {
    return say('Remove everything from your cart?', { pending: confirm({ type: 'clear-cart' }, 'clear the cart', 'Your cart is empty.'), topic: 'cart' });
  }
  const wantsRemoveCart = /\b(remove|delete|take (out|off)|drop|undo)\b/.test(t);
  if (wantsRemoveCart && item) {
    const line = state.cart.find((l) => l.id === item.product.id);
    if (!line) return say(`${labelOf(item.product.name)} isn’t in your cart. ${cartSummary(state.cart)}`, { topic: 'cart' });
    const rest = state.cart.filter((l) => l.id !== line.id);
    return say(`Remove ${line.quantity} × ${labelOf(line.name)} (${fmt(priceCart([line]).lines[0].lineCents)}) from your cart?`, {
      pending: confirm({ type: 'remove-from-cart', productId: line.id }, `remove ${line.name}`, `Removed. ${cartSummary(rest)}`), topic: 'cart',
    });
  }
  if (/\b(re-?order|buy (it|those|that) again|same (order|as last time)|repeat (my|the) (last )?order)\b/.test(t)) {
    const latest = state.orders?.[0];
    if (!latest) return say('There’s no earlier order to reorder from yet.');
    const current = orderCatalog(user, state.catalog);
    if (latest.items.some(i => !current.some(p => p.id === i.product_id && (!p.id.startsWith('sample-') || p.name === i.name)))) return say('That order contains a pack or an unavailable item. Review your current packs and store picks before adding them again.');
    const lines: PriceLine[] = latest.items.map((i) => {
      const product = current.find((p) => p.id === i.product_id);
      return { id: i.product_id, name: i.name, listCents: toCents(product?.price ?? 0), quantity: i.quantity, subscription: false, frequency: '30' };
    });
    const items: CartAddition[] = lines.map((l) => ({ productId: l.id, quantity: l.quantity, subscription: false }));
    const names = listOf(lines.map((l) => `${l.quantity} × ${labelOf(l.name)}`));
    const after = cartSummary([...state.cart, ...lines]);
    return say(`Reorder your last simulated order — ${names} — at today’s prices as a one-time purchase? Then: ${after}`, {
      pending: confirm({ type: 'add-to-cart', items }, `reorder ${names}`, `Added. ${after} Auto-delivery stays off unless you turn it on for each item.`), topic: 'cart',
    });
  }
  const wantsAdd = /\b(add|put|get|order|buy|include)\b/.test(t) && (/\b(pack|cart|bottle|unit|refill)\b/.test(t) || !!item);
  if (wantsAdd) {
    if (!item) return say(/\bpack\b/.test(t) ? 'Which pack — AM, Midday or PM?' : 'I couldn’t match that to a product. Name a pack (AM, Midday, PM) or a product from the store.');
    const product = item.product;
    if (!canPurchase(product, user) || (!state.catalog.some((p) => p.id === product.id) && !isPackId(product.id) && !orderCatalog(user, state.catalog).some(p => p.id === product.id && p.name === product.name))) return say('That item isn’t available to buy here.');
    const subscription = /\b(subscri|auto-?delivery|recurring|every \d+ days|monthly)\b/.test(t);
    const quantity = quantityOf(t);
    const already = state.cart.find((l) => l.id === product.id);
    if (already) return say(`${labelOf(product.name)} is already in your cart (${already.quantity} ×). ${cartSummary(state.cart)}`, { topic: 'cart' });
    const listCents = toCents(product.price);
    const unit = subscription ? subUnitCents(listCents) : listCents;
    const line: PriceLine = { id: product.id, name: product.name, listCents, quantity, subscription, frequency: '30', packSlot: item.pack?.slot, contents: item.pack?.items.map((p) => p.id) };
    const after = cartSummary([...state.cart, line]);
    const shown = item.pack ? `Keel ${item.pack.slot} pack (${listOf(item.pack.items.map(shortName))})` : labelOf(product.name);
    const what = `${quantity} × ${shown} for ${fmt(unit)} each, ${subscription ? 'on 30-day auto-delivery' : 'one-time'}`;
    return say(`Add ${what} to your cart? Then: ${after}`, {
      pending: confirm({ type: 'add-to-cart', items: [{ productId: product.id, quantity, subscription }] }, `add ${product.name}`, `Added. ${after}`),
      topic: 'cart', productId: product.id,
    });
  }

  // 13. Questions about the day, the plan and the data on file.
  // The sample-trend explanation is a demo-character answer; a member's question about a session stays open for the coach.
  if (user.demo && /\bwhy\b/.test(t) && /(ride|session|workout|train)/.test(t) && /(easy|light|recovery|slow|low)/.test(t)) {
    const u = user;
    const from = u.metrics.hrv.trend[0];
    const training = eventsOn(u, now).find((e) => e.kind === 'training');
    return withQuestion(state, say(`Because your ${u.device} sample shows HRV at ${u.metrics.hrv.current} ms${from ? `, down from ${from} ms over the past week` : ''}, and ${u.metrics.sleep.current} hours of sleep, the plan keeps tonight’s session easy. Source: ${u.device} sample readings.`,
      { topic: 'ride', eventId: training?.id }));
  }
  if (/\blunch\b|noon/.test(t) && /(what|how|should|overlap|do about|remind|pack)/.test(t)) {
    const noon = eventsOn(user, now).find((e) => e.kind === 'meeting' && new Date(e.starts_at).getHours() === 12);
    if (!noon) return withQuestion(state, say('Lunch is clear today — nothing on the calendar overlaps it. Your midday pack goes with a meal whenever it suits you.', { topic: 'lunch' }));
    const rest = { ...user, calendar: (user.calendar ?? []).filter((e) => e.id !== noon.id) };
    // one question at a time: this reply already asks about the meeting, so no intake question is added
    return say(`${noon.title} at ${clockOf(noon.starts_at)} overlaps lunch. Take a short break before it so your midday pack stays on time. Want me to remove that meeting?`, {
      topic: 'lunch', eventId: noon.id,
      pending: confirm({ type: 'remove-event', eventId: noon.id }, `remove ${noon.title}`, `Removed ${noon.title}. Lunch is clear now, so the overlap reminder is gone. ${agenda(rest, now)}`),
    });
  }
  if (/\bpack\b/.test(t) || (slotOf(t) && /(take|have|scheduled|in my)/.test(t))) {
    if (!item?.pack) return withQuestion(state, say(`Here is your routine. ${planFor(user).slotSummary.join('. ')}.`, { topic: 'packs' }));
    if (item.product.id.startsWith('sample-')) {
      const contents = item.product.description?.replace(/^Sample pack built from your profile: /, '') || item.product.name;
      return say('Your ' + item.pack.slot + ' sample pack contains ' + contents + '. ' +
        (user.completed?.includes(item.product.id) ? 'Logged today.' : 'Not logged yet.'), { topic: 'packs', productId: item.product.id });
    }
    const logged = item.pack.items.every((p) => user.completed?.includes(p.id));
    return withQuestion(state, say(`The ${item.pack.slot} pack contains ${listOf(item.pack.items.map(shortName))}. Sample price ${fmt(toCents(item.product.price ?? 0))} for one unit of each. ${logged ? 'It’s logged for today.' : 'Not logged yet.'}`,
      { topic: 'packs', productId: item.product.id }));
  }
  if (/\b(dna|genes?|genetic|genome|cyp1a2|methylation)\b/.test(t)) {
    return say(`${user.geneticsNote || 'No genetic report is on file.'} That note is not a verified genotype, and I can’t turn DNA into a supplement or dose — review any result with a genetics professional.`, { topic: 'dna' });
  }
  if (/\b(blood|labs?|panel|apob|hba1c|glucose|vitamin d|biomarkers?|results|bloodwork)\b/.test(t)) {
    const labs = planFor(user).labSummary;
    return withQuestion(state, say(labs ? `${labs}. Source: ${user.demo
      ? 'the sample panel entered in Intake. Ask your clinician how these compare'
      : 'the values entered in Intake. Ask a licensed clinician or pharmacist how these compare'} with the lab’s reference ranges.`
      : 'No blood panel is on file. You can add values in Intake if you want to review them.', { topic: 'labs' }));
  }
  if (/\b(what does|how does) my day look like\b|\btoday'?s plan\b|\bwhat('?s| is) (on|planned for) (today|my (calendar|agenda|schedule))\b|\bwhat'?s (next|up|on later)\b|\bdaily (plan|briefing)\b|\bbriefing\b|\bmy day\b|\b(regimen|routine|what do i take|what should i take|supplements? (do|should) i take|my supplements|what am i taking|my plan)\b/.test(t)) {
    const plan = planFor(user);
    return withQuestion(state, say(`${agenda(user, now)} ${plan.advice}${plan.readings ? ` ${plan.readings}.` : ''} ${loggedText(user)} Routine: ${plan.slotSummary.join('; ')}.`, { topic: 'day' }));
  }
  if (/\b(sleep|slept|hrv|heart rate|resting|readiness|recovery score|whoop|oura|wearable|ring|band|biometrics?|readings|device)\b/.test(t)) {
    const plan = planFor(user);
    if (!user.demo) {
      // A member's readings are their own, from a linked device or an import — never a sample to preview.
      const aboutOwn = /\b(my|last night|last week|today|this week|current|latest|score|average|did i|was i|am i|do i|have i)\b/.test(t)
        || /\b(hrv|readiness|whoop|oura|wearable|ring|band|biometrics?|readings|device)\b/.test(t);
      // a general question ("how can I sleep better?") is left open for the coach
      if (!aboutOwn) return { text: HELP_LINE, handled: false, topic: 'sleep' };
      return withQuestion(state, say(state.readings
        ? readingsLine(state.readings)
        : 'No device readings are on file yet. Connect WHOOP, or import a wearable export, in Profile → Connections & Wearables.', { topic: 'readings' }));
    }
    return withQuestion(state, say(plan.readings
      ? `${plan.readings}. Readiness ${user.readiness.score} out of 100 (${user.readiness.status}). Source: the ${user.device} sample — not a live connection.`
      : 'No wearable sample is selected. Choose WHOOP or Oura Ring in Devices & reports to preview sample readings.', { topic: 'readings' }));
  }
  if (/\b(what do i need to buy|need to (buy|reorder|refill|restock)|running low|low stock|refill|reorder|what should i buy|restock|out of stock|do i need more)\b/.test(t)) {
    const low = user.inventory.filter((p) => scheduled(p) && !excludedProduct(user, p) && typeof p.daysRemaining === 'number' && p.daysRemaining <= 7);
    const inCart = new Set(state.cart.map((l) => l.id));
    const latest = state.orders?.[0];
    const recent = latest ? ` Your last simulated order was ${latest.order_number} with ${latest.items.map((i) => `${i.quantity} × ${labelOf(i.name)}`).join(', ')} — check it before buying duplicates.` : '';
    return withQuestion(state, say(low.length
      ? `Running low: ${listOf(low.map((p) => `${shortName(p)} (${p.daysRemaining} days left${inCart.has(p.id) ? ', already in your cart' : ''})`))}.${recent} Buying is optional — nothing is added unless you ask.`
      : `Nothing is running low, so there’s nothing you need to buy.${recent}`, { topic: 'buy' }));
  }
  if (/\b(medication|medicine|meds|drug|interact|dose|dosage|allerg|pregnan|breastfeed|peptide|injection|prescri|diagnos|condition|disease|symptom|pain|hurt|sick|side effect)\b/.test(t)) {
    return say('Have a clinician or pharmacist check ingredients against your medications and allergies before changing anything — I don’t advise on doses, interactions or treatment.', { topic: 'safety' });
  }
  if (/\b(i prefer|i'?d like|remind me|reminder|notification|reminders?)\b/.test(t) && /\b(evening|morning|night|afternoon|am|pm|noon|midday)\b/.test(t)) {
    const when = /\b(evening|night|pm)\b/.test(t) ? 'evening' : /\b(morning|am)\b/.test(t) ? 'morning' : 'midday';
    return say(`Save “${when} reminders” as a preference? It changes only when I suggest checking in — never a dose. You can see, edit or forget it in Privacy & Consent.`, {
      pending: confirm({ type: 'set-preference', key: 'reminder_time', value: when }, `${when} reminders`, `Saved: ${when} reminders. It never changes your regimen — manage it in Privacy & Consent.`),
      topic: 'preference',
    });
  }

  // 14. Not something the rules can answer honestly.
  return { text: HELP_LINE, handled: false };
}

/** The only facts a model may see about a fictional persona: allowlisted, typed, no page contents or free-text titles. */
export function demoSnapshot(state: KeelState) {
  const u = state.user;
  const plan = planFor(u);
  const labs = u.baselineDiagnostics?.bloodwork;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return {
    persona: u.name,
    fictional: true,
    goals: (u.goals ?? []).filter((g) => GOAL_OPTIONS.includes(g)),
    device: u.device ?? 'Off',
    readings: u.device && u.device !== 'Off'
      ? { sleep_hours: u.metrics.sleep.current, hrv_ms: u.metrics.hrv.current, resting_hr: u.metrics.rhr.current, readiness: u.readiness.score, source: `${u.device} sample` }
      : null,
    labs: labs ? { apoB_mg_dL: num(labs.apoB), hba1c_percent: num(labs.hba1c), fasting_glucose_mg_dL: num(labs.fastingGlucose), vitaminD_ng_mL: num(labs.vitaminD) } : null,
    genetics: u.geneticsNote ?? null,
    medications: u.baselineDiagnostics?.medicalHistory?.medicationsPeptides ?? null,
    allergies: u.baselineDiagnostics?.medicalHistory?.allergies ?? null,
    sport: u.baselineDiagnostics?.sportsProfile?.primaryDiscipline ?? null,
    today: plan.events.map((e) => ({ at: clockOf(e.starts_at), kind: e.kind, past: new Date(e.starts_at) < state.now })),
    regimen: plan.slotSummary,
    logged: loggedText(u),
    cart: cartSummary(state.cart),
    subscriptions: state.subscriptions.map((s) => ({ name: s.product_name, status: s.status, next: s.next_delivery, cadence_days: s.cadence_days })),
    spending: state.orders?.length ? fmt(state.orders.reduce((sum, o) => sum + toCents(o.total), 0)) : '$0.00',
    missing: state.declined ? null : plan.question || null,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
