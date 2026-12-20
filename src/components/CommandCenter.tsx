import React, { useEffect, useRef, useState } from 'react';
import { Check, Mic, PanelRightOpen, Send, Volume2, Zap } from 'lucide-react';
import { cn } from '../lib/utils';
import { useConsent } from '../lib/consent';
import { useVoiceState, voice, type VoicePhase } from '../lib/voiceBridge';
import type { KeelBrain, KeelMessage } from '../lib/useKeelBrain';

type Props = {
  brain: KeelBrain;
  aiConsented: boolean;
  onOpenConsent: () => void;
  onOpenChat: () => void;
};

const PHASE_TEXT: Record<VoicePhase, string> = {
  unavailable: 'Voice is not available in this browser — you can still type.',
  off: 'Voice is off while AI analysis is off.',
  idle: 'Choose “Talk to Keel” and speak, or type below.',
  requesting: 'Waiting for microphone permission…',
  listening: 'Listening — speak now.',
  thinking: 'Thinking…',
  speaking: 'Speaking — choose Stop to interrupt.',
};

const CHIPS = ['What is on today?', 'What is in my midday pack?', 'How much is my cart?', 'What should I reorder?'];
const BUTTON = 'relative min-h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-40';

const timeOf = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/**
 * Quick Assist — a second window onto the one Keel conversation. Every question goes to the
 * same dispatcher as the side chat and the voice widget (src/lib/keel.ts), so the answer,
 * the confirmations and the actions are identical wherever the visitor asks.
 */
export function CommandCenter({ brain, aiConsented, onOpenConsent, onOpenChat }: Props) {
  const { messages, typing, pending, ask, answerPending, note } = brain;
  const { isGranted } = useConsent();
  const voiceState = useVoiceState();
  const [input, setInput] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages, typing, pending]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || typing) return;
    setInput('');
    await ask(text, 'quick-assist');
  };

  const talk = () => {
    if (!voice.available()) { note(PHASE_TEXT.unavailable); return; }
    if (!voice.talk()) note('The voice assistant is still loading — try again in a moment.');
  };

  const readAloud = async (message: KeelMessage) => {
    if (reading === message.id) { voice.stop(); setReading(null); return; }
    setReading(message.id);
    if (!(await voice.readAloud(message.text))) note('Audio could not start on this device — the reply is here in text.');
    setReading(null);
  };

  const busy = voiceState.phase === 'listening' || voiceState.phase === 'thinking' || voiceState.phase === 'speaking';

  return (
    <div className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-190px)] min-h-[480px]" data-testid="quick-assist">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#e3e3e3]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-orange-500/15 border border-orange-500/25">
            <Zap className="w-4 h-4 text-stone-500" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-[#0a0a0a]">Quick Assist</h1>
            <p className="text-[11px] text-stone-500">The same Keel as the chat and the voice assistant — one conversation, three ways in</p>
          </div>
        </div>
        <button type="button" onClick={aiConsented ? talk : onOpenConsent} className={cn(BUTTON, 'flex-shrink-0 bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} data-testid="quick-assist-talk">
          <Mic className="w-4 h-4" aria-hidden="true" />Talk to Keel
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-[#e3e3e3] bg-[#f4f4f4] px-3 py-1.5 text-xs" data-testid="quick-assist-voice-phase" data-phase={voiceState.phase}>
        <span className="inline-flex items-center gap-2 text-stone-700">
          <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', busy ? 'bg-emerald-600 animate-pulse' : voiceState.error ? 'bg-red-600' : 'bg-stone-400')} />
          {voiceState.error === 'denied' ? 'Microphone access was denied. Allow it from the address bar, or keep typing.' : PHASE_TEXT[voiceState.phase]}
        </span>
        {busy && (
          <button type="button" className={cn(BUTTON, 'border border-[#0a0a0a] bg-white text-[#0a0a0a]')} onClick={() => voice.stop()} data-testid="quick-assist-stop">Stop</button>
        )}
      </div>

      {!aiConsented && (
        <div className="mt-3 rounded-2xl border border-[#e3e3e3] bg-white p-4 text-xs text-stone-600 flex flex-wrap items-center justify-between gap-2" role="status">
          <span>Answers come from your own plan on this device. Open questions and voice need your OK first — nothing has been sent.</span>
          <button type="button" onClick={onOpenConsent} className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')}>Allow AI analysis</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-4 space-y-3" aria-live="polite" aria-label="Conversation with Keel">
        {messages.map((message) => {
          if (message.role === 'note') {
            return <p key={message.id} role="status" className="mx-auto max-w-[92%] rounded-xl bg-stone-200/70 px-3 py-1.5 text-center text-[11px] text-stone-700">{message.text}</p>;
          }
          const isKeel = message.role === 'keel';
          return (
            <div key={message.id} className={cn('flex', isKeel ? 'justify-start' : 'justify-end')}>
              <div className={cn(
                'max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line',
                isKeel ? 'bg-white border border-[#e3e3e3] text-[#0a0a0a] rounded-bl-sm' : 'bg-[#0a0a0a] text-white rounded-br-sm',
              )}>
                {message.text}
                <span className={cn('mt-1 flex items-center gap-1.5 text-[10px]', isKeel ? 'text-stone-500' : 'text-white/60')}>
                  {message.via === 'voice' && <span className="font-mono uppercase tracking-wider">voice</span>}
                  {isKeel && message.via !== 'system' && <span>{message.mode === 'ai' ? 'Live AI' : 'Local rules'}</span>}
                  <span>{timeOf(message.at)}</span>
                  {isKeel && message.via !== 'system' && aiConsented && (
                    <button type="button" onClick={() => void readAloud(message)} aria-pressed={reading === message.id} aria-label={reading === message.id ? 'Stop reading aloud' : 'Read this reply aloud'} className={cn(BUTTON, 'h-8 min-h-0 w-8 px-0 rounded-md text-stone-500 hover:text-[#0a0a0a] before:absolute before:-inset-1.5 before:content-[\'\']', reading === message.id && 'bg-[#0a0a0a] text-white')}>
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
            </div>
          );
        })}
        {typing && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2.5 rounded-2xl bg-white border border-[#e3e3e3] text-xs text-stone-500 inline-flex items-center gap-2" role="status">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0a0a0a] animate-pulse" aria-hidden="true" />Keel is thinking…
            </div>
          </div>
        )}
        {pending?.kind === 'confirm' && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#0a0a0a] bg-white px-4 py-2.5 text-xs" role="group" aria-label="Confirm or decline">
            <Check className="h-4 w-4 text-stone-400" aria-hidden="true" /><span>Yes or no?</span>
            <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} onClick={() => void answerPending(true)}>Yes</button>
            <button type="button" className={cn(BUTTON, 'border border-[#e3e3e3] bg-white text-stone-700')} onClick={() => void answerPending(false)}>No</button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="flex gap-1.5 flex-wrap pb-2" aria-label="Try asking">
        {CHIPS.map((chip) => (
          <button key={chip} type="button" disabled={typing} onClick={() => { void ask(chip, 'quick-assist'); }} className={cn(BUTTON, 'min-h-0 rounded-full border border-[#e3e3e3] bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 hover:text-[#0a0a0a] hover:bg-[#f4f4f4] before:absolute before:-inset-y-2.5 before:inset-x-0 before:content-[\'\']')}>{chip}</button>
        ))}
      </div>

      <form onSubmit={(e) => void submit(e)} className="flex items-center gap-2 p-1.5 rounded-2xl bg-white border border-[#e3e3e3] focus-within:border-orange-500/40 transition-colors">
        <label htmlFor="qa-input" className="sr-only">Ask Keel anything</label>
        <input
          id="qa-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={400}
          placeholder={aiConsented ? 'Ask about your day, packs, cart, labs…' : 'Ask about your day, packs or cart…'}
          className="min-h-11 flex-1 bg-transparent text-sm text-[#0a0a0a] placeholder:text-stone-400 focus:outline-none px-2"
        />
        <button type="submit" disabled={!input.trim() || typing} aria-label="Send" className={cn(BUTTON, 'w-11 px-0 bg-[#0a0a0a] hover:bg-[#e2452a] text-white')}>
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onOpenChat} aria-label="Open this conversation in the side panel" title="Open in the side panel" className={cn(BUTTON, 'w-11 px-0 border border-[#e3e3e3] bg-white text-stone-600 hover:text-[#0a0a0a]')}>
          <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
      <p className="text-[10px] text-stone-600 pt-1.5">Same Keel as the side chat and the voice assistant · actions happen only after you confirm · demo orders are simulated</p>
    </div>
  );
}
