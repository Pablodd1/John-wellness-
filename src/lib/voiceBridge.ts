/**
 * The one link between the VoiceLayer engine and the React app.
 *
 * Typed chat, Quick Assist and the voice widget all share one dispatcher: on
 * every utterance the engine asks this bridge (CONFIG.hostCommand) before its
 * own parser, and the bridge forwards to whichever brain is mounted
 * (useKeelBrain). The bridge also tracks the real microphone / speech state
 * so the page can show it, and owns the speaking pace.
 *
 * Nothing here starts the microphone: capture begins only from a deliberate
 * tap (voice.talk()), and consent to AI processing gates whether the widget
 * is visible at all.
 */
import { useSyncExternalStore } from 'react';
import { speechText } from './speech';

type Engine = {
  reveal?: () => void;
  show?: () => void;
  wake?: () => Promise<void>;
  pause?: () => void;
  stop?: () => void;
  close?: () => void;
  turnOff?: () => void;
  speak?: (text: string) => Promise<boolean>;
  setSpeechRate?: (rate: number) => number;
  supportsRecognition?: boolean;
  supportsSpeech?: boolean;
  lastSpeakPath?: string | null;
  config?: Record<string, unknown>;
};

export type VoicePhase = 'unavailable' | 'off' | 'idle' | 'requesting' | 'listening' | 'thinking' | 'speaking';
export type VoiceState = {
  phase: VoicePhase;
  panelOpen: boolean;
  rate: number;
  /** 'cloud' | 'browser' — which engine produced the last utterance */
  lastPath: string | null;
  error: 'denied' | 'no-mic' | 'network' | null;
  recognition: boolean;
};

export type VoiceRate = 1 | 1.2;

export type VoiceHandlers = {
  /** AI-processing consent: false hides the widget and releases the microphone */
  enabled: boolean;
  /** the shared dispatcher; resolves null only when the utterance was superseded */
  command: (text: string) => Promise<{ text: string; spoken?: string } | null>;
  /** what is said the first time the visitor wakes the assistant ('' = silent) */
  greeting: () => string;
  /** every caption the engine shows, so typed chat can mirror the voice conversation */
  onLine?: (kind: 'user' | 'bot' | 'sys', text: string) => void;
};

const RATE_KEY = 'keel_speech_rate';
/** 'on' once the app has confirmed the voice widget for this browser; index.html boots the engine off without it. */
const CONFIRMED_KEY = 'keel_voice';
export const VOICE_RATES: { value: VoiceRate; label: string }[] = [{ value: 1, label: 'Normal 1.0×' }, { value: 1.2, label: 'Fast 1.2×' }];
export const TEST_LINE = 'Hi, I’m Keel. This is how I sound at the pace you choose.';

const PHASE_TEXT: Record<VoicePhase, string> = {
  unavailable: 'Voice is not available in this browser — you can still type.',
  off: 'Voice is off while AI analysis is off.',
  idle: 'Tap the circle or “Talk to Keel” and speak.',
  requesting: 'Waiting for microphone permission…',
  listening: 'Listening — speak now.',
  thinking: 'Thinking…',
  speaking: 'Speaking — tap Stop to interrupt.',
};

/** One honest line about the voice state, for the chat panel and Quick Assist. */
export function voiceStatusText(state: VoiceState): string {
  if (state.error === 'denied') return 'Microphone access was denied. Allow it from the address bar, then tap “Talk to Keel” again — or keep typing.';
  if (state.error === 'no-mic') return 'No microphone was found on this device. Plug one in, or keep typing.';
  if (state.error === 'network') return 'Speech recognition could not reach its service (network). Check the connection and try again — or keep typing.';
  if (state.phase !== 'off' && state.phase !== 'unavailable' && !state.recognition) {
    return 'This browser cannot listen (no speech recognition). Voice works in Chrome or Edge — typing works here.';
  }
  return PHASE_TEXT[state.phase];
}

const readRate = (): VoiceRate => {
  try {
    return Number(localStorage.getItem(RATE_KEY)) === 1 ? 1 : 1.2;
  } catch {
    return 1.2;
  }
};

let state: VoiceState = { phase: 'idle', panelOpen: false, rate: readRate(), lastPath: null, error: null, recognition: true };
const listeners = new Set<() => void>();
const set = (patch: Partial<VoiceState> | ((prev: VoiceState) => Partial<VoiceState>)) => {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const getSnapshot = () => state;
export function useVoiceState(): VoiceState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

const engine = () => (window as unknown as { VoiceLayer?: Engine }).VoiceLayer;
let handlers: VoiceHandlers | null = null;
let installed = false;
let greeted = false;

const detail = <T,>(e: Event): T => (e as CustomEvent<T>).detail ?? ({} as T);

function onState(e: Event) {
  const s = detail<{ state?: string }>(e).state;
  if (!s) return;
  if (s === 'disabled') { set({ phase: 'unavailable' }); return; }
  const next: VoicePhase = s === 'listening' ? 'listening' : s === 'thinking' ? 'thinking' : s === 'speaking' ? 'speaking' : 'idle';
  // the permission prompt is still open while the engine reports idle
  set((prev) => ({ phase: next === 'idle' && prev.phase === 'requesting' ? 'requesting' : next }));
}

function onMic(e: Event) {
  const phase = detail<{ phase?: string }>(e).phase;
  if (phase === 'request') set({ phase: 'requesting', error: null });
  else if (phase === 'granted') set({ phase: 'listening', error: null });
  else if (phase === 'denied') set({ phase: 'idle', error: 'denied' });
  else if (phase === 'released') set((prev) => (prev.phase === 'listening' || prev.phase === 'requesting' ? { phase: 'idle' } : {}));
}

function onGlass(e: Event) {
  const s = detail<{ state?: string }>(e).state;
  if (s === 'closed' || s === 'asleep') set({ panelOpen: false, phase: 'idle' });
  else if (s === 'open' || s === 'awake') set({ panelOpen: true });
}

function onLine(e: Event) {
  const d = detail<{ kind?: 'user' | 'bot' | 'sys'; text?: string }>(e);
  if (d.kind && d.text) handlers?.onLine?.(d.kind, d.text);
}

/** Wire the engine hooks and the state listeners. Idempotent; safe to call before the engine script has run. */
function install(): boolean {
  const eng = engine();
  if (!eng) return false;
  if (!installed) {
    installed = true;
    const cfg = (eng.config ?? {}) as Record<string, unknown>;
    cfg.hostCommand = async (text: string) => {
      const reply = await handlers?.command(text);
      return reply ? { text: reply.text, spoken: reply.spoken } : null;
    };
    cfg.hostGreeting = () => {
      if (greeted) return '';
      greeted = true;
      return handlers?.greeting() ?? '';
    };
    if (cfg.emit && typeof cfg.emit === 'object') (cfg.emit as Record<string, unknown>).lines = true;
    window.addEventListener('voicelayer:state', onState);
    window.addEventListener('voicelayer:mic', onMic);
    window.addEventListener('voicelayer:glass', onGlass);
    window.addEventListener('voicelayer:line', onLine);
    set({ recognition: !!eng.supportsRecognition });
  }
  return true;
}

/** The engine's visitor mode ('on' | 'min' | 'off') read from its own root; null until it has mounted. */
function engineMode(): string | null {
  try {
    return document.getElementById('voicelayer-root')?.shadowRoot?.querySelector('.vl-root')?.getAttribute('data-mode') ?? null;
  } catch {
    return null;
  }
}

let retryTimer: number | null = null;

/** Install the hooks as soon as the engine script has run (it is deferred, so it may be later than the app). */
function ensureInstalled(): boolean {
  if (install()) return true;
  if (retryTimer === null) {
    let tries = 0;
    const stop = () => { if (retryTimer !== null) { window.clearInterval(retryTimer); retryTimer = null; } };
    retryTimer = window.setInterval(() => {
      if (install()) {
        stop();
        if (handlers) configureVoice(handlers);
      } else if (++tries > 40) {
        stop();
        set({ phase: 'unavailable' });            // the engine never arrived: say so instead of pretending
      }
    }, 250);
  }
  return false;
}

/**
 * Called by the app whenever consent or the mounted brain changes.
 * Without AI-processing consent the widget is switched off (microphone released). With consent it is
 * brought back once per browser; a visitor who switched voice help off themselves keeps that choice —
 * "Talk to Keel" always brings it back.
 */
export function configureVoice(next: VoiceHandlers) {
  handlers = next;
  if (!ensureInstalled()) return;
  const eng = engine();
  eng?.setSpeechRate?.(state.rate);
  const mode = engineMode();
  let confirmed = false;
  try { confirmed = localStorage.getItem(CONFIRMED_KEY) === 'on'; } catch { /* storage is optional */ }
  if (!next.enabled) {
    eng?.stop?.();
    try { window.speechSynthesis?.cancel(); } catch { /* no browser voice */ }   // in-flight read-aloud stops with consent
    if (mode && mode !== 'off') eng?.turnOff?.();   // it boots switched off without consent: no notice needed then
    try { localStorage.removeItem(CONFIRMED_KEY); } catch { /* storage is optional */ }
    set({ phase: 'off', panelOpen: false });
    return;
  }
  if (!confirmed || state.phase === 'off' || state.phase === 'unavailable') {
    if (mode === 'off') eng?.reveal?.();            // back asleep — nothing starts until a tap
    try { localStorage.setItem(CONFIRMED_KEY, 'on'); } catch { /* storage is optional */ }
  }
  set((prev) => (prev.phase === 'off' || prev.phase === 'unavailable' ? { phase: 'idle' } : {}));
}

export const voice = {
  /** true when the engine is loaded and this browser can recognise or synthesize speech */
  available: () => {
    const eng = engine();
    return !!eng && (!!eng.supportsRecognition || !!eng.supportsSpeech);
  },
  /** Must run inside a click: opens the glass panel and wakes the assistant (greeting, then the microphone). */
  talk(): boolean {
    const eng = engine();
    if (!eng?.wake) return false;
    eng.reveal?.();
    void eng.wake();
    set({ panelOpen: true, error: null });
    return true;
  },
  /** stop listening and stop speaking; the panel stays */
  stop() { engine()?.stop?.(); },
  /** back to "tap to start": speech cancelled, microphone released, glass stays visible */
  pause() { engine()?.pause?.(); },
  setRate(rate: VoiceRate) {
    try { localStorage.setItem(RATE_KEY, String(rate)); } catch { /* storage is optional */ }
    engine()?.setSpeechRate?.(rate);
    set({ rate });
  },
  /** read one line out loud (chat read-aloud) at the selected pace; resolves true when it finished */
  readAloud(text: string): Promise<boolean> {
    return engine()?.speak?.(speechText(text)) ?? Promise.resolve(false);
  },
  /**
   * "Test voice": a short neutral sentence, no microphone, no personal data.
   * Uses the cloud voice when AI processing is allowed, otherwise the browser's own voice only.
   */
  async testVoice(aiAllowed: boolean): Promise<{ played: boolean; path: string | null }> {
    const eng = engine();
    if (aiAllowed && eng?.speak) {
      const played = await eng.speak(TEST_LINE);
      set({ lastPath: eng.lastSpeakPath ?? null });
      return { played, path: eng.lastSpeakPath ?? null };
    }
    return browserOnly(TEST_LINE, state.rate);
  },
};

// Some browsers stop firing events for an utterance nothing holds a reference to.
let held: SpeechSynthesisUtterance | null = null;

/** Browser speech synthesis directly — for the no-consent test and as a last resort. */
function browserOnly(text: string, rate: number): Promise<{ played: boolean; path: 'browser' }> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance !== 'function') return resolve({ played: false, path: 'browser' });
    try { synth.cancel(); } catch { /* ignore */ }
    const utterance = new SpeechSynthesisUtterance(speechText(text));
    utterance.rate = rate;
    let done = false;
    const finish = (played: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      held = null;
      set({ lastPath: 'browser' });
      resolve({ played, path: 'browser' });
    };
    // some engines never fire an event (no voices installed): give up honestly after a few seconds
    let guard = setTimeout(() => finish(false), 9000);
    utterance.onstart = () => { clearTimeout(guard); guard = setTimeout(() => finish(false), 12000); };
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);
    try { held = utterance; synth.speak(utterance); } catch { finish(false); }
  });
}
