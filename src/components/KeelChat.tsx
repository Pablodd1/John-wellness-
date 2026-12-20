import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Mic, Send, ShieldCheck, Square, Volume2, X } from 'lucide-react';
import { CuasarLogo } from './CuasarLogo';
import { cn } from '../lib/utils';
import type { UserProfile } from '../types';
import { useConsent } from '../lib/consent';
import { fetchMemoryCount, useCoachMemory } from '../lib/coachMemory';
import { VOICE_RATES, useVoiceState, voice, type VoicePhase } from '../lib/voiceBridge';
import type { KeelBrain } from '../lib/useKeelBrain';

type Props = {
  brain: KeelBrain;
  user: UserProfile;
  onClose: () => void;
  onOpenConsent: () => void;
};

const PHASE_TEXT: Record<VoicePhase, string> = {
  unavailable: 'Voice is not available in this browser — you can still type.',
  off: 'Voice is off while AI analysis is off.',
  idle: 'Tap the circle or “Talk to Keel” and speak.',
  requesting: 'Waiting for microphone permission…',
  listening: 'Listening — speak now.',
  thinking: 'Thinking…',
  speaking: 'Speaking — tap Stop to interrupt.',
};

const SUGGESTIONS = ['What does my day look like?', 'What is in my midday pack?', 'How much is my cart?'];
const BUTTON = 'relative min-h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-40';

export function KeelChat({ brain, user, onClose, onOpenConsent }: Props) {
  const { messages, typing, pending, mode, ask, answerPending, note } = brain;
  const { isGranted, grant, state: consentState } = useConsent();
  const aiConsented = isGranted('ai_processing');
  const { enabled: memoryOn } = useCoachMemory();
  const voiceState = useVoiceState();
  const [input, setInput] = useState('');
  const [autoRead, setAutoRead] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [ackChecked, setAckChecked] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastKeelRef = useRef<string | null>(null);
  const autoReadRef = useRef(autoRead);
  autoReadRef.current = autoRead;

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages, typing, pending]);

  // Signed-in members: how much the assistant remembers from earlier visits (read-only count).
  useEffect(() => {
    if (!aiConsented || !memoryOn || user.demo) { setSavedCount(null); return; }
    let alive = true;
    void fetchMemoryCount().then((count) => { if (alive) setSavedCount(count); });
    return () => { alive = false; };
  }, [aiConsented, memoryOn, user.demo, consentState]);

  // Auto-read the newest Keel reply once, in the same conversation the voice panel uses.
  const newestKeel = [...messages].reverse().find((m) => m.role === 'keel' && m.via !== 'system');
  useEffect(() => {
    if (!autoRead || !newestKeel || newestKeel.id === lastKeelRef.current || !aiConsented) return;
    lastKeelRef.current = newestKeel.id;
    void readAloud(newestKeel);
  }, [newestKeel?.id, autoRead, aiConsented]); // eslint-disable-line react-hooks/exhaustive-deps

  const readAloud = async (message: { id: string; text: string }) => {
    if (speakingId === message.id) { voice.stop(); setSpeakingId(null); return; }
    setSpeakingId(message.id);
    const ok = await voice.readAloud(message.text);
    if (!ok) note('Audio could not start on this device — the reply is here in text.');
    setSpeakingId(null);
  };

  // The brain adds both sides of a typed exchange to the conversation; voice lines arrive through the engine.
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || typing) return;
    setInput('');
    await ask(text, 'text');
  };

  const sendText = async (text: string) => {
    await ask(text, 'text');
  };

  const runTest = async () => {
    setTestResult('Playing…');
    const result = await voice.testVoice(aiConsented);
    if (!result.played) setTestResult('Audio could not start on this device. Check the volume or another browser.');
    else if (result.path === 'cloud') setTestResult(`Played with the cloud voice at ${voiceState.rate}×.`);
    else setTestResult(`Played with this device’s browser voice at ${voiceState.rate}×.`);
  };

  const talk = () => {
    if (!aiConsented) { note('Allow AI analysis first — the voice assistant needs it. Nothing has been sent.'); return; }
    if (!voice.available()) { note(PHASE_TEXT.unavailable); return; }
    if (!voice.talk()) note('The voice assistant is still loading — try again in a moment.');
  };

  const busy = voiceState.phase === 'listening' || voiceState.phase === 'thinking' || voiceState.phase === 'speaking';

  return (
    <div className="flex h-full flex-col bg-white border-l border-[#e3e3e3]">
      {/* Header: one assistant, typed and spoken */}
      <div className="border-b border-[#e3e3e3] px-3.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CuasarLogo size="sm" showSubtitle={false} />
            <span
              className="truncate font-mono text-[10.5px] uppercase tracking-[0.06em] text-stone-500"
              data-testid="chat-mode"
              title={user.demo && mode === 'ai' ? 'Bounded session: only the character’s sample facts and what you type are sent, for a limited number of turns.' : undefined}
            >
              {user.demo ? (mode === 'ai' ? 'Demo · live AI' : 'Demo · local rules') : mode === 'ai' ? 'Coach · live AI' : 'Coach · local answers'}
            </span>
          </div>
          <button type="button" className={cn(BUTTON, 'w-11 px-0 bg-white border border-[#e3e3e3] text-stone-600 hover:text-[#0a0a0a]')} onClick={onClose} aria-label="Close chat">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="radiogroup" aria-label="Voice speed" className="flex rounded-lg border border-[#e3e3e3] overflow-hidden">
            {VOICE_RATES.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={voiceState.rate === option.value}
                onClick={() => voice.setRate(option.value)}
                className={cn('min-h-11 px-2.5 text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500', voiceState.rate === option.value ? 'bg-[#0a0a0a] text-white' : 'bg-white text-stone-600 hover:bg-[#f4f4f4]')}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button type="button" className={cn(BUTTON, 'w-11 px-0', autoRead ? 'bg-[#0a0a0a] text-white' : 'bg-white border border-[#e3e3e3] text-stone-600 hover:text-[#0a0a0a]')} aria-pressed={autoRead} onClick={() => setAutoRead((v) => !v)} title="Read each new reply out loud" aria-label="Read replies aloud">
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={cn(BUTTON, 'bg-white border border-[#e3e3e3] text-stone-700 hover:text-[#0a0a0a]')} onClick={() => void runTest()} title="Play a short neutral sentence — no microphone, no personal data" data-testid="test-voice">
            Test voice
          </button>
          <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} onClick={talk} data-testid="talk-to-keel">
            <Mic className="h-4 w-4" aria-hidden="true" />Talk to Keel
          </button>
        </div>
      </div>

      {testResult && <p role="status" className="px-4 py-2 text-xs text-stone-600 border-b border-[#e3e3e3]">{testResult}</p>}

      {/* Voice state: honest, live, with a Stop control */}
      <div className="flex items-center justify-between gap-2 border-b border-[#e3e3e3] bg-[#f4f4f4] px-4 py-2 text-xs" data-testid="voice-phase" data-phase={voiceState.phase}>
        <span className="inline-flex items-center gap-2 text-stone-700">
          <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', busy ? 'bg-emerald-600 animate-pulse' : voiceState.error ? 'bg-red-600' : 'bg-stone-400')} />
          {voiceState.error === 'denied' ? 'Microphone access was denied. Allow it from the address bar, or keep typing.' : PHASE_TEXT[voiceState.phase]}
        </span>
        {busy && (
          <button type="button" className={cn(BUTTON, 'border border-[#0a0a0a] bg-white text-[#0a0a0a]')} onClick={() => voice.stop()} data-testid="voice-stop">
            <Square className="h-3.5 w-3.5" aria-hidden="true" />Stop
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-stone-50/50" aria-live="polite" aria-label="Conversation with Keel">
        {aiConsented && savedCount !== null && savedCount > 0 && (
          <div className="mr-auto max-w-[92%] rounded-2xl border border-[#e3e3e3] bg-white px-4 py-3 text-xs text-stone-600" role="status">
            <strong className="text-[#0a0a0a]">The assistant remembers you.</strong> {savedCount} saved message{savedCount === 1 ? '' : 's'} from earlier visits. Erase them any time in Privacy &amp; Consent.
          </div>
        )}

        {!aiConsented && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3" role="status" data-testid="consent-card">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#0a0a0a]">
              <ShieldCheck className="h-5 w-5 text-stone-400" aria-hidden="true" />AI analysis is paused
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              Typed questions still get answers from {user.demo ? 'the fictional profile' : 'your own plan'} on this device. Open questions and voice need your OK first — nothing has been sent.
            </p>
            <button type="button" aria-expanded={disclosureOpen} onClick={() => setDisclosureOpen((open) => !open)} className={cn(BUTTON, 'text-emerald-700 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/15')}>
              What exactly would be shared?{disclosureOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
            {disclosureOpen && (
              <ul className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700" aria-label="Data that would be shared with the AI service">
                {user.demo ? (
                  <>
                    <li>• The fictional character’s sample facts: goals, sample readings, sample labs, today’s schedule and your cart</li>
                    <li>• Anything you type or say to Keel</li>
                    <li className="pt-1 text-slate-500">Nothing is stored on a server in the demo. Withdraw any time in Privacy &amp; Consent.</li>
                  </>
                ) : (
                  <>
                    <li>• Profile metrics: sleep, HRV, resting heart rate, training load</li>
                    <li>• Your goals, regimen, calendar times and anything you type or dictate</li>
                    <li>• Your questions and the assistant’s replies, saved so it remembers you next time — erase them any time in Privacy &amp; Consent</li>
                    <li className="pt-1 text-slate-500">You can withdraw this consent at any time — withdrawal stops all future processing.</li>
                  </>
                )}
              </ul>
            )}
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
              <input type="checkbox" checked={ackChecked} onChange={(e) => setAckChecked(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange-500" />
              <span className="text-xs text-stone-700">I understand what will be shared and I allow AI analysis.</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={!ackChecked} onClick={() => grant('ai_processing')} className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a] disabled:bg-white disabled:text-stone-400 disabled:border-[#e3e3e3]')} data-testid="enable-ai">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Enable AI analysis
              </button>
              <button type="button" onClick={onOpenConsent} className={cn(BUTTON, 'underline text-stone-600')}>Privacy &amp; Consent</button>
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isKeel = message.role === 'keel';
          if (message.role === 'note') {
            return <p key={message.id} role="status" className="mx-auto max-w-[92%] rounded-xl bg-stone-200/70 px-3 py-1.5 text-center text-[11px] text-stone-700">{message.text}</p>;
          }
          return (
            <div key={message.id} className={cn('flex max-w-[92%] flex-col', isKeel ? 'mr-auto items-start' : 'ml-auto items-end', message.via === 'system' && 'max-w-full')}>
              <div className={cn('px-4 py-3 text-xs leading-relaxed shadow-sm whitespace-pre-line', isKeel ? 'rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white text-[#0a0a0a]' : 'rounded-2xl rounded-tr-sm bg-[#3d3d3d] text-white')} data-role={message.role}>
                {message.text}
              </div>
              <div className={cn('mt-1 flex items-center gap-1.5 text-[10.5px] text-stone-500')}>
                {message.via === 'voice' && <span className="font-mono uppercase tracking-wider">voice</span>}
                {isKeel && message.via !== 'system' && <span>{message.mode === 'ai' ? 'Live AI' : 'Local rules'}</span>}
                {isKeel && message.via !== 'system' && aiConsented && (
                  <button type="button" onClick={() => void readAloud(message)} aria-pressed={speakingId === message.id} aria-label={speakingId === message.id ? 'Stop reading aloud' : 'Read this reply aloud'} className={cn(BUTTON, 'h-8 min-h-0 w-8 px-0 rounded-md hover:bg-stone-200 before:absolute before:-inset-1.5 before:content-[\'\']', speakingId === message.id && 'bg-[#0a0a0a] text-white hover:bg-[#0a0a0a]')}>
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {typing && (
          <div className="mr-auto flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-4 py-3 text-xs text-stone-500" role="status" data-testid="typing">
            <span className="h-2 w-2 rounded-full bg-stone-400 animate-pulse" aria-hidden="true" />Keel is thinking…
          </div>
        )}

        {pending?.kind === 'confirm' && (
          <div className="mr-auto flex flex-wrap items-center gap-2 rounded-2xl border border-[#0a0a0a] bg-white px-4 py-3 text-xs" role="group" aria-label="Confirm or decline">
            <Check className="h-4 w-4 text-stone-400" aria-hidden="true" /><span>Say yes or no:</span>
            <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} onClick={() => void answerPending(true)} data-testid="confirm-yes">Yes</button>
            <button type="button" className={cn(BUTTON, 'border border-[#e3e3e3] bg-white text-stone-700')} onClick={() => void answerPending(false)} data-testid="confirm-no">No</button>
          </div>
        )}
      </div>

      {/* Suggestions + input */}
      <form onSubmit={(e) => void submit(e)} className="border-t border-[#e3e3e3] p-3 space-y-2 bg-white">
        <div className="flex flex-wrap gap-1.5" aria-label="Try asking">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" disabled={typing} onClick={() => { setInput(''); void sendText(suggestion); }} className={cn(BUTTON, 'min-h-0 rounded-full border border-[#e3e3e3] bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 hover:text-[#0a0a0a] hover:bg-[#f4f4f4] before:absolute before:-inset-y-2.5 before:inset-x-0 before:content-[\'\']')}>
              {suggestion}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="keel-input" className="sr-only">Message Keel</label>
          <input
            id="keel-input"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
            placeholder={aiConsented ? 'Ask about your day, packs, cart, labs…' : 'Ask about your day, packs or cart…'}
            autoComplete="off"
            maxLength={400}
            className="min-h-11 flex-1 rounded-xl border border-[#e3e3e3] bg-white px-3.5 text-sm text-[#0a0a0a] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <button type="submit" disabled={!input.trim() || typing} aria-label="Send message" className={cn(BUTTON, 'min-h-11 w-11 px-0 bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} data-testid="send">
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
