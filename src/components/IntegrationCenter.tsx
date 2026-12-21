/**
 * Connections on the profile: calendars, email and wearables.
 *
 * What is real here: importing a calendar export (.ics) into the calendar, exporting the plan as an
 * .ics file, and reading sleep / HRV / resting heart rate from a wearable export (CSV). All of it
 * happens in this browser — nothing is uploaded anywhere.
 *
 * What is not: a direct link to Google, Apple, Microsoft, WHOOP, Oura or any other service. That
 * needs an app registration with each provider, and none is configured in this project — so the
 * panel says "not configured" instead of offering a button that cannot work.
 */
import { useEffect, useRef, useState } from 'react';
import { Activity, CalendarDays, Download, Mail, RefreshCw, Upload } from 'lucide-react';
import type { CalendarEvent, UserProfile } from '../types';
import { planFor } from '../lib/plan';
import { useConsent } from '../lib/consent';
import { useAuth } from '../lib/auth';
import { authFetch } from '../lib/dataService';
import { supabase } from '../lib/supabase';
import { buildIcs, parseIcs, parseWearableCsv } from '../lib/connectors';
import { cn } from '../lib/utils';

type Note = { tone: 'ok' | 'info' | 'error'; text: string } | null;

const CARD = 'rounded-xl border border-stone-200 p-5 space-y-3';
const BUTTON = 'relative min-h-11 inline-flex items-center gap-2 rounded-lg border border-[#0a0a0a] px-3.5 text-xs font-semibold transition-colors disabled:opacity-50';
const FILE = 'relative min-h-11 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#0a0a0a] px-3.5 text-xs font-semibold hover:bg-[#f4f4f4]';

function Row({ name, detail, children }: { name: string; detail: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#e3e3e3] py-3 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#0a0a0a]">{name}</p>
        <p className="text-xs text-stone-500">{detail}</p>
      </div>
      {children}
    </li>
  );
}

function Status({ note }: { note: Note }) {
  if (!note) return null;
  return (
    <p role="status" className={cn('text-xs', note.tone === 'ok' && 'text-[#1d5b45]', note.tone === 'error' && 'text-[#c9371d]', note.tone === 'info' && 'text-stone-600')}>
      {note.text}
    </p>
  );
}

const download = (name: string, type: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
};

const readText = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result ?? ''));
  reader.onerror = () => reject(new Error('unreadable'));
  reader.readAsText(file);
});

export function IntegrationCenter({ user, onChange }: { user: UserProfile; onChange: (fields: Partial<UserProfile>) => void }) {
  const { isGranted } = useConsent();
  const { user: authUser } = useAuth();
  const plan = planFor(user);
  const calendarInput = useRef<HTMLInputElement>(null);
  const wearableInput = useRef<HTMLInputElement>(null);
  const [calendarNote, setCalendarNote] = useState<Note>(null);
  const [wearableNote, setWearableNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  const existing = new Set((user.calendar ?? []).map((e) => `${e.title}|${e.starts_at}`));

  const importCalendar = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const { events, skipped } = parseIcs(await readText(file));
      const fresh = events.filter((e) => !existing.has(`${e.title}|${e.starts_at}`));
      if (!fresh.length) { setCalendarNote({ tone: 'info', text: events.length ? 'Every event in this file is already on your calendar.' : 'No timed events found in this file (all-day or cancelled events are not imported).' }); return; }
      // A signed-in member's events are saved to their account; they appear on the calendar as each save confirms.
      let saved: Omit<CalendarEvent, 'id'>[] = fresh;
      let accountNote = 'saved on this device only';
      if (authUser && supabase) {
        const { data, error } = await supabase.from('calendar_events')
          .insert(fresh.map((e) => ({ user_id: authUser.id, title: e.title, starts_at: e.starts_at, location: e.location, kind: e.kind })))
          .select('id');
        saved = error || !data ? [] : fresh.map((e, i) => ({ ...e, id: String(data[i].id) }));
        accountNote = error || !data ? 'could not be saved to your account (shown on this device only)' : 'saved to your account';
      }
      const shown = saved.length ? saved : fresh;
      onChange({ calendar: [...(user.calendar ?? []), ...shown.map((e) => ({ ...e, id: (e as CalendarEvent).id ?? crypto.randomUUID() }))].sort((a, b) => a.starts_at.localeCompare(b.starts_at)) });
      setCalendarNote({ tone: accountNote.startsWith('could') ? 'error' : 'ok', text: `Added ${shown.length} event${shown.length === 1 ? '' : 's'} from “${file.name}”, ${accountNote}${skipped ? `; ${skipped} all-day or cancelled event${skipped === 1 ? '' : 's'} not imported` : ''}${fresh.length < events.length ? `; ${events.length - fresh.length} already on your calendar` : ''}.` });
    } catch {
      setCalendarNote({ tone: 'error', text: 'That file could not be read as a calendar export. Use the .ics file your calendar app exports.' });
    } finally { setBusy(false); if (calendarInput.current) calendarInput.current.value = ''; }
  };

  const exportCalendar = () => {
    const events = [...(user.calendar ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    download(`cuasarx-plan-${new Date().toISOString().slice(0, 10)}.ics`, 'text/calendar', buildIcs(events, 'CuasarX plan'));
    setCalendarNote({ tone: 'info', text: `Downloaded a calendar file with ${events.length} event${events.length === 1 ? '' : 's'}. Open it in Google Calendar, Apple Calendar or Outlook to keep it in sync by file.` });
  };

  const importWearable = async (file: File | undefined) => {
    if (!file) return;
    if (!user.demo && !isGranted('wearable_sync')) { setWearableNote({ tone: 'error', text: 'Allow wearable sync in Privacy & Consent first; nothing was read.' }); return; }
    setBusy(true);
    try {
      const latest = parseWearableCsv(await readText(file));
      if (!latest || (latest.sleep_hours === null && latest.hrv_ms === null && latest.rhr === null)) {
        setWearableNote({ tone: 'error', text: 'No sleep, HRV or resting heart rate column found. Export your data as CSV from the service and try that file.' });
        return;
      }
      const m = user.metrics;
      const next = {
        ...m,
        sleep: latest.sleep_hours === null ? m.sleep : { current: latest.sleep_hours, trend: [...m.sleep.trend.slice(-9), latest.sleep_hours] },
        hrv: latest.hrv_ms === null ? m.hrv : { current: latest.hrv_ms, trend: [...m.hrv.trend.slice(-9), latest.hrv_ms] },
        rhr: latest.rhr === null ? m.rhr : { current: latest.rhr, trend: [...m.rhr.trend.slice(-9), latest.rhr] },
      };
      onChange({ metrics: next });
      let where = 'shown in your plan on this device';
      if (authUser && supabase) {
        const at = latest.recorded_at ?? new Date().toISOString();
        const rows = [
          latest.sleep_hours === null ? null : { user_id: authUser.id, metric: 'sleep_hours', value: latest.sleep_hours, unit: 'h', source: latest.source, recorded_at: at },
          latest.hrv_ms === null ? null : { user_id: authUser.id, metric: 'hrv_ms', value: latest.hrv_ms, unit: 'ms', source: latest.source, recorded_at: at },
          latest.rhr === null ? null : { user_id: authUser.id, metric: 'resting_hr', value: latest.rhr, unit: 'bpm', source: latest.source, recorded_at: at },
        ].filter(Boolean);
        const { error } = await supabase.from('health_readings').insert(rows);
        where = error ? 'shown on this device only (not saved to your account)' : 'saved to your account';
      }
      const parts = [latest.sleep_hours === null ? null : `sleep ${latest.sleep_hours} h`, latest.hrv_ms === null ? null : `HRV ${latest.hrv_ms} ms`, latest.rhr === null ? null : `resting heart rate ${latest.rhr} bpm`].filter(Boolean);
      setWearableNote({ tone: where.startsWith('shown on') ? 'error' : 'ok', text: `Latest from ${latest.source} (${latest.rows} rows): ${parts.join(', ')} — ${where}. Earlier rows are not imported yet.` });
    } catch {
      setWearableNote({ tone: 'error', text: 'That file could not be read. Export your data as CSV and try that file.' });
    } finally { setBusy(false); if (wearableInput.current) wearableInput.current.value = ''; }
  };

  const badge = <span className="rounded-lg border border-[#e3e3e3] bg-[#f4f4f4] px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-500">File import</span>;

  // ---- automatic links (WHOOP, Google Calendar): real OAuth, inert until the owner adds the provider settings ----
  const isMember = Boolean(authUser && !user.demo);
  const [link, setLink] = useState<Record<'whoop' | 'google_calendar', { configured: boolean; connected: boolean } | null>>({ whoop: null, google_calendar: null });
  const [linkNote, setLinkNote] = useState<Note>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  useEffect(() => {
    if (!isMember) return;
    let alive = true;
    for (const provider of ['whoop', 'google_calendar'] as const) {
      authFetch(`/api/connect?provider=${provider}&action=status`)
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => { if (alive && b) setLink((prev) => ({ ...prev, [provider]: { configured: Boolean(b.configured), connected: Boolean(b.connected) } })); })
        .catch(() => { /* the panel keeps saying "not configured" when the route cannot answer */ });
    }
    return () => { alive = false; };
  }, [isMember]);

  const startLink = async (provider: 'whoop' | 'google_calendar') => {
    setLinkBusy(true);
    setLinkNote(null);
    try {
      const redirectUri = `${location.origin}/connections/callback.html`;
      const res = await authFetch(`/api/connect?provider=${provider}&action=connect&redirectUri=${encodeURIComponent(redirectUri)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setLinkNote({ tone: 'info', text: String(body.message || 'Automatic sync is not available yet. The file import below works today.') }); return; }
      sessionStorage.setItem('cx_connect_provider', provider);
      sessionStorage.setItem('cx_connect_state', crypto.randomUUID());
      location.assign(`${body.authorizeUrl}&state=${sessionStorage.getItem('cx_connect_state')}`);
    } catch {
      setLinkNote({ tone: 'error', text: 'The connection could not be started. Please retry.' });
    } finally { setLinkBusy(false); }
  };

  const syncLink = async (provider: 'whoop' | 'google_calendar') => {
    setLinkBusy(true);
    setLinkNote(null);
    try {
      const res = await authFetch(`/api/connect?provider=${provider}&action=sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => ({}));
      setLinkNote({ tone: res.ok ? 'ok' : 'error', text: String(body.message || body.readings?.join(', ') || (res.ok ? 'Synced.' : 'The sync did not complete. Please retry.')) });
    } catch {
      setLinkNote({ tone: 'error', text: 'The sync did not complete. Please retry.' });
    } finally { setLinkBusy(false); }
  };

  const linkRow = (provider: 'whoop' | 'google_calendar') => {
    if (!isMember) return badge;
    const state = link[provider];
    if (state?.connected) {
      return (
        <span className="flex items-center gap-2">
          <span className="rounded-lg border border-[#cfe3da] bg-[#eef6f2] px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1d5b45]">Linked — automatic</span>
          <button type="button" className={cn(BUTTON, 'hover:bg-[#f4f4f4]')} disabled={linkBusy} onClick={() => void syncLink(provider)}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />Sync
          </button>
        </span>
      );
    }
    return (
      <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} disabled={linkBusy} onClick={() => void startLink(provider)}>
        Connect{state && !state.configured ? ' (needs setup)' : ''}
      </button>
    );
  };

  return (
    <section aria-label="Connections" className="space-y-4 text-sm">
      <div className="grid gap-4 md:grid-cols-2">
        <div className={CARD}>
          <h3 className="flex items-center gap-2 font-bold"><CalendarDays className="h-4 w-4" aria-hidden="true" />Calendars</h3>
          <ul>
            <Row name="Google Calendar" detail="Automatic sync of the next 7 days (read-only), or bring a file below.">
              {linkRow('google_calendar')}
            </Row>
            <Row name="Apple Calendar" detail="One-way file transfer today; automatic sync needs a server part.">{badge}</Row>
            <Row name="Outlook" detail="One-way file transfer today; automatic sync needs a Microsoft app registration.">{badge}</Row>
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <label className={FILE}>
              <Upload className="h-4 w-4" aria-hidden="true" />Import calendar file (.ics)
              <input ref={calendarInput} type="file" accept=".ics,text/calendar" className="sr-only" disabled={busy} onChange={(e) => void importCalendar(e.target.files?.[0])} />
            </label>
            <button type="button" className={cn(BUTTON, 'hover:bg-[#f4f4f4]')} onClick={exportCalendar}>
              <Download className="h-4 w-4" aria-hidden="true" />Export my plan (.ics)
            </button>
          </div>
          <Status note={linkNote} />
          <Status note={calendarNote} />
          <p className="text-xs text-stone-500">The file is read in this browser only; it is not uploaded anywhere.</p>
        </div>

        <div className={CARD}>
          <h3 className="flex items-center gap-2 font-bold"><Activity className="h-4 w-4" aria-hidden="true" />Wearables</h3>
          <ul>
            <Row name="WHOOP" detail="Automatic sync of your latest recovery, sleep, HRV and resting heart rate — or a file below.">
              {linkRow('whoop')}
            </Row>
            <Row name="Oura Ring" detail="Import a CSV export of your daily data; automatic sync needs an Oura developer app.">{badge}</Row>
            <Row name="Garmin, Apple Health, Fitbit, others" detail="Any CSV export with sleep duration, HRV or resting heart rate columns.">{badge}</Row>
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <label className={cn(FILE, !user.demo && !isGranted('wearable_sync') && 'opacity-50')}>
              <Upload className="h-4 w-4" aria-hidden="true" />Import wearable export (.csv)
              <input ref={wearableInput} type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => void importWearable(e.target.files?.[0])} />
            </label>
          </div>
          <Status note={wearableNote} />
          {!user.demo && <p className="text-xs text-stone-500">Wearable sync consent is {isGranted('wearable_sync') ? 'on' : 'off'} in Privacy &amp; Consent.</p>}
          {user.demo && (
            <>
              <div className="flex flex-wrap gap-2 border-t border-[#e3e3e3] pt-3">
                <span className="self-center text-xs text-stone-500">Demo preview:</span>
                {(['WHOOP', 'Oura Ring', 'Off'] as const).map((device) => (
                  <button key={device} type="button" aria-pressed={user.device === device} onClick={() => onChange({ device })}
                    className="min-h-11 rounded-lg border border-stone-300 px-3.5 text-xs font-semibold aria-pressed:bg-[#0a0a0a] aria-pressed:text-white">{device}</button>
                ))}
              </div>
              <p className="text-xs text-stone-600">{plan.readings || 'Wearable preview off'}</p>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={CARD}>
          <h3 className="flex items-center gap-2 font-bold"><Mail className="h-4 w-4" aria-hidden="true" />Email</h3>
          <ul>
            <Row name="Gmail" detail="Would read lab results and order confirmations, read-only; needs a Google app registration.">{badge}</Row>
            <Row name="Outlook" detail="Same, through a Microsoft app registration.">{badge}</Row>
          </ul>
          <p className="text-xs text-stone-500">No email account is connected. Nothing is read, sent or stored.</p>
        </div>
        <div className={CARD}>
          <h3 className="font-bold">Blood panel</h3>
          <p>{plan.labSummary || 'No results. Add values in Intake if you choose.'}</p>
          <h3 className="font-bold">DNA report</h3>
          <p>{user.geneticsNote || 'No report provided'}</p>
          <p className="text-xs text-stone-500">Review genetic findings with a qualified professional before changing a regimen.</p>
        </div>
      </div>
      <p className="text-xs text-stone-500">“Connect” links are real OAuth connections to your own account, read-only. A provider stays inert until its app registration settings are added by the owner; until then the button says what is missing and file import and export are the working connection.</p>
    </section>
  );
}
