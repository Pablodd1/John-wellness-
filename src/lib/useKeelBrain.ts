/**
 * The mounted Keel brain. One instance lives in the app shell; the chat panel,
 * Quick Assist and the voice bridge all call `ask`.
 *
 * Order of answering: the deterministic dispatcher first (src/lib/keel.ts —
 * no network). If it says the question is open-ended AND the visitor allowed
 * AI processing, the live model answers: through the bounded demo route for a
 * fictional character, or through the signed-in /api/coach for a member.
 * A turn that is superseded (the visitor moved on) is dropped, never shown.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MOCK_PRODUCTS, SYNTHETIC_USERS } from '../data';
import type { DemoOrder, UserProfile } from '../types';
import type { PriceLine } from './money';
import { priceCart } from './money';
import { authFetch, fetchMyOrders, type SubscriptionRow } from './dataService';
import { demoSnapshot, respond, type KeelAction, type KeelPending, type KeelState, type KeelTurn, type MemberReadings } from './keel';
import { registerAsk } from './keelBus';
import { coachContext } from './plan';
import { speechText } from './speech';
import { configureVoice } from './voiceBridge';

/** Member orders from the database, in the same summary shape the dispatcher reads. */
export async function loadMemberOrders(userId: string): Promise<DemoOrder[]> {
  const rows = await fetchMyOrders(userId);
  return (Array.isArray(rows) ? rows : []).map((row, index) => ({
    id: String(row.id ?? index),
    order_number: String(row.order_number ?? ''),
    total: Number(row.total ?? 0),
    payment_status: 'test_simulated',
    fulfillment_status: 'Demo',
    shipping_address: null,
    created_at: String(row.created_at ?? ''),
    items: (Array.isArray(row.items) ? row.items : []).map((item: Record<string, unknown>) => ({
      product_id: String(item?.product_id ?? ''), name: String(item?.name ?? item?.product_id ?? 'item'), quantity: Number(item?.quantity ?? 1),
    })),
  }));
}

export type KeelMessage = {
  id: string;
  role: 'user' | 'keel' | 'note';
  text: string;
  via?: 'text' | 'voice' | 'quick-assist' | 'system';
  mode?: 'rules' | 'ai';
  at: string;
};

type Options = {
  user: UserProfile;
  cart: PriceLine[];
  /** order summaries: the persona's simulated orders in the demo, the member's own orders when signed in */
  orders?: DemoOrder[];
  subscriptions: SubscriptionRow[];
  aiConsented: boolean;
  memoryOn: boolean;
  deviceAverages?: unknown;
  /** a member's newest device readings (only while wearable sync is allowed) */
  readings?: MemberReadings | null;
  onAction: (action: KeelAction) => void;
};

export type KeelBrain = {
  messages: KeelMessage[];
  typing: boolean;
  /** a confirmation the assistant is waiting for ("Add the midday pack?") */
  pending: KeelPending | null;
  /** how the last answer was produced */
  mode: 'rules' | 'ai' | null;
  ask: (text: string, source: 'text' | 'voice' | 'quick-assist', opts?: { forceModel?: boolean }) => Promise<string | null>;
  /** answer the pending confirmation by button */
  answerPending: (yes: boolean) => Promise<void>;
  note: (text: string) => void;
};

const DEMO_LIMIT_LINE = 'The live AI limit for this demo was reached. I’ll keep answering from your plan, packs and cart.';
const UNAVAILABLE_LINE = 'The live AI didn’t answer just now, so I can’t help with that question at the moment. I can still walk through today’s plan, your packs, calendar, labs, orders and the store.';
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function greetingFor(user: UserProfile): string {
  return user.demo
    ? `Hi ${user.name.split(' ')[0]}. Ask about today’s calendar, your AM / Midday / PM packs, labs or orders — or say “open my regimen”. This demo uses local rules and fictional data; open questions use the live AI only if you allow it.`
    : 'Hi. Ask about your plan, your regimen, your calendar or your cart. Open questions go to the live coach only while AI analysis is on.';
}

async function askModel(text: string, state: KeelState, session: { token: string | null }, memoryOn: boolean, deviceAverages?: unknown) {
  const history = state.history.slice(-6).map((h) => ({ role: h.role === 'assistant' ? 'assistant' as const : 'user' as const, content: h.text.slice(0, 400) }));
  if (state.user.demo) {
    const persona = SYNTHETIC_USERS.find((u) => u.id === state.user.id)?.id;
    if (!persona) return { reply: '', unavailable: true };
    const res = await fetch('/api/keel-demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(9500),
      body: JSON.stringify({ persona, message: text, snapshot: demoSnapshot(state), history, session: session.token }),
    });
    if (res.status === 429) { session.token = null; return { reply: DEMO_LIMIT_LINE, unavailable: true }; }
    if (!res.ok) return { reply: '', unavailable: true };
    const data = await res.json();
    session.token = typeof data.session === 'string' ? data.session : null;
    return { reply: String(data.reply || ''), unavailable: false };
  }
  // Members: the signed-in coach, with its authentication gate and conversation memory.
  const res = await authFetch('/api/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: text,
      memory: memoryOn,
      // the route writes a spoken answer only for a question that arrived by microphone
      source: state.source === 'voice' ? 'voice' : 'chat',
      context: {
        ...coachContext(state.user),
        // the member's own newest readings, so the answer can speak to last night
        readings: state.readings ?? null,
        deviceAverages,
        topProducts: MOCK_PRODUCTS.filter((p) => p.riskLevel === 'low' && !['clinical_review', 'not_recommended'].includes(p.status))
          .slice(0, 12).map(({ name, category, price }) => ({ name, category, price })),
      },
    }),
  });
  if (!res.ok) return { reply: '', unavailable: true };
  const data = await res.json();
  if (data.provider === 'context-synthesis') return { reply: '', unavailable: true };
  return { reply: String(data.reply || ''), unavailable: false };
}

export function useKeelBrain(options: Options): KeelBrain {
  const { user, cart, aiConsented } = options;
  const latest = useRef(options);
  latest.current = options;

  const history = useRef<KeelTurn[]>([]);
  const pendingRef = useRef<KeelPending | null>(null);
  const declined = useRef(false);
  const session = useRef<{ token: string | null }>({ token: null });
  const live = useRef(0);

  const [messages, setMessages] = useState<KeelMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [pending, setPending] = useState<KeelPending | null>(null);
  const [mode, setMode] = useState<'rules' | 'ai' | null>(null);

  const push = useCallback((message: Omit<KeelMessage, 'id' | 'at'>) => {
    setMessages((prev) => [...prev.slice(-79), { ...message, id: uid(), at: new Date().toISOString() }]);
  }, []);
  const note = useCallback((text: string) => push({ role: 'note', text, via: 'system' }), [push]);

  // A new persona (or account) starts a clean conversation — nothing carries over.
  useEffect(() => {
    history.current = [];
    pendingRef.current = null;
    declined.current = false;
    session.current = { token: null };
    live.current++;
    setPending(null);
    setTyping(false);
    setMode(null);
    setMessages([{ id: uid(), role: 'keel', text: greetingFor(user), via: 'system', mode: 'rules', at: new Date().toISOString() }]);
  }, [user.id]);

  const buildState = (source: KeelState['source']): KeelState => {
    const o = latest.current;
    return {
      user: o.user,
      catalog: MOCK_PRODUCTS,
      cart: o.cart,
      price: priceCart(o.cart),
      subscriptions: o.subscriptions,
      orders: o.orders,
      history: history.current.slice(-12),
      pending: pendingRef.current,
      now: new Date(),
      source,
      declined: declined.current,
      readings: o.readings ?? undefined,
    };
  };

  const ask = useCallback(async (text: string, source: KeelState['source'], opts?: { forceModel?: boolean }): Promise<string | null> => {
    const clean = text.trim();
    if (!clean) return null;
    const token = ++live.current;
    const stale = () => live.current !== token;
    const shown = source === 'voice' ? null : source;          // voice lines arrive through the engine's own captions
    if (shown) push({ role: 'user', text: clean, via: shown });
    setTyping(true);
    try {
      const state = buildState(source);
      // forceModel: a request the rules should not intercept (e.g. evaluating a peer's insight)
      let reply = opts?.forceModel ? { text: '', handled: false } : respond(clean, state);
      let used: 'rules' | 'ai' = 'rules';
      if (!reply.handled && latest.current.aiConsented) {
        const model = await askModel(clean, state, session.current, latest.current.memoryOn, latest.current.deviceAverages);
        // Consent withdrawn while the request was in flight: the answer is dropped, never shown or spoken.
        if (!latest.current.aiConsented) { if (shown) note('AI analysis was turned off — that answer was discarded.'); return null; }
        if (stale()) { if (shown) note('Skipped — you moved on to a new question.'); return null; }
        if (model.reply) {
          reply = { ...reply, text: model.reply, handled: true };
          if (!model.unavailable) used = 'ai';
        } else if (model.unavailable) {
          reply = { ...reply, text: UNAVAILABLE_LINE, handled: true };     // say what happened, not the generic help line
        }
      }
      if (stale()) { if (shown) note('Skipped — you moved on to a new question.'); return null; }
      history.current = [...history.current.slice(-15),
        { role: 'user', text: clean },
        { role: 'assistant', text: reply.text, topic: reply.topic, eventId: reply.eventId, productId: reply.productId, asked: reply.asked }];
      pendingRef.current = reply.pending ?? null;        // a new request always drops an older confirmation
      setPending(pendingRef.current);
      if (reply.declined) declined.current = true;
      // Quick Assist is a page of its own: an answer that merely comes with a page change must not close it.
      const stays = reply.action?.type === 'navigate' && reply.action.incidental;
      if (reply.action && !(stays && source === 'quick-assist')) latest.current.onAction(reply.action);
      setMode(used);
      if (shown) push({ role: 'keel', text: reply.text, via: shown, mode: used });
      return reply.text;
    } finally {
      if (!stale()) setTyping(false);
    }
  }, [push, note]);

  // Members' own orders are loaded by the app shell and passed in through `options.orders`.

  const answerPending = useCallback(async (yes: boolean) => {
    await ask(yes ? 'Yes' : 'No', 'text');
  }, [ask]);

  // The voice bridge and Quick Assist reach the brain through stable references.
  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    registerAsk((text, source) => askRef.current(text, source));
    return () => registerAsk(null);
  }, []);
  const noteRef = useRef(note);
  noteRef.current = note;
  useEffect(() => {
    configureVoice({
      enabled: aiConsented,
      command: async (text) => {
        const reply = await askRef.current(text, 'voice');
        return reply ? { text: reply, spoken: speechText(reply) } : null;
      },
      greeting: () => {
        const name = latest.current.user.name.split(' ')[0];
        return name && name !== 'Member' ? `Hi ${name}. What would you like to check?` : 'Hi. What would you like to check?';
      },
      onLine: (kind, text) => {
        if (kind === 'user') push({ role: 'user', text, via: 'voice' });
        else if (kind === 'bot') push({ role: 'keel', text, via: 'voice', mode: modeRef.current ?? undefined });
        else noteRef.current(text);
      },
    });
  }, [aiConsented, push]);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  return useMemo(() => ({ messages, typing, pending, mode, ask, answerPending, note }), [messages, typing, pending, mode, ask, answerPending, note]);
}
