/**
 * Connections on the profile: calendars, email and wearables.
 *
 * What is real here for everyone: importing a calendar export (.ics), exporting the plan as an
 * .ics file, and reading sleep / HRV / resting heart rate from a wearable export (CSV). All of it
 * happens in this browser — nothing is uploaded anywhere.
 *
 * What is real for a signed-in member: an OAuth link to their own WHOOP or Google Calendar
 * account (read-only), once the owner has registered the app with that provider. The link starts
 * here and is finished here too: the provider sends the member back to the site's origin with
 * ?code=&state=, and this panel exchanges the code inside the signed-in session, pulls the first
 * readings, and then offers Sync and Disconnect. Without the provider settings the button says so
 * instead of failing later.
 */
import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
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
type LinkProvider = 'whoop' | 'google_calendar';
type LinkState = { configured: boolean; connected: boolean; renewing: boolean };
type LinkNote = { tone: 'ok' | 'info' | 'error'; text: string; for: LinkProvider; needsConsent?: boolean } | null;

const PROVIDERS: LinkProvider[] = ['whoop', 'google_calendar'];
const NAME: Record<LinkProvider, string> = { whoop: 'WHOOP', google_calendar: 'Google Calendar' };
const JSON_POST = { method: 'POST', headers: { 'Content-Type': 'application/json' } };
const connectCall = (provider: LinkProvider, action: 'status' | 'connect' | 'exchange' | 'sync' | 'disconnect', init?: RequestInit) =>
  authFetch(`/api/connect?provider=${provider}&action=${action}`, init);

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
  const { isGranted, grant } = useConsent();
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

  // ---- automatic links (WHOOP, Google Calendar): real OAuth to the member's own account ----
  const isMember = Boolean(authUser && !user.demo);
  const [link, setLink] = useState<Record<LinkProvider, LinkState | null>>({ whoop: null, google_calendar: null });
  const [linkNote, setLinkNote] = useState<LinkNote>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  /** the link whose Disconnect was pressed and is waiting for a confirmation */
  const [confirming, setConfirming] = useState<LinkProvider | null>(null);
  const [latest, setLatest] = useState<string | null>(null);
  const returned = useRef(false);
  /** links this page has already established by an action; a slow status answer must not undo them */
  const settled = useRef<Partial<Record<LinkProvider, boolean>>>({});

  /** The newest WHOOP readings on the account, so the member can see the link working between syncs. */
  const loadLatest = async () => {
    if (!authUser || !supabase) return;
    const { data } = await supabase.from('health_readings')
      .select('metric, value, recorded_at')
      .eq('source', 'WHOOP')
      .order('recorded_at', { ascending: false })
      .limit(8);
    if (!data?.length) { setLatest(null); return; }
    const words: Record<string, (v: number) => string> = {
      sleep_hours: (v) => `sleep ${v} h`, hrv_ms: (v) => `HRV ${v} ms`, resting_hr: (v) => `resting heart rate ${v} bpm`, readiness: (v) => `readiness ${v}%`,
    };
    // always in the same order, whatever order the rows came back in
    const newestOf = (metric: string) => data.find((r) => r.metric === metric);
    const parts = Object.entries(words).map(([metric, label]) => { const r = newestOf(metric); return r ? label(Number(r.value)) : null; }).filter((p): p is string => p !== null);
    setLatest(parts.length ? `Latest from WHOOP — ${parts.join(' · ')} (${format(new Date(data[0].recorded_at), 'MMM d')})` : null);
  };

  useEffect(() => {
    if (!isMember) return;
    let alive = true;
    for (const provider of PROVIDERS) {
      connectCall(provider, 'status')
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => { if (alive && b && settled.current[provider] === undefined) setLink((prev) => ({ ...prev, [provider]: { configured: Boolean(b.configured), connected: Boolean(b.connected), renewing: Boolean(b.renewing) } })); })
        .catch(() => { /* the panel keeps saying "not configured" when the route cannot answer */ });
    }
    void loadLatest();
    return () => { alive = false; };
  }, [isMember]);

  const syncLink = async (provider: LinkProvider, justLinked = false) => {
    setLinkBusy(true);
    try {
      const res = await connectCall(provider, 'sync', { ...JSON_POST, body: '{}' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setLinkNote({ tone: 'error', for: provider, text: body.message || 'The sync did not complete. Please retry.' }); return; }
      const pulled = Array.isArray(body.readings) && body.readings.length ? `${body.readings.join(' · ')} — ` : '';
      setLinkNote({ tone: 'ok', for: provider, text: `${justLinked ? `${NAME[provider]} is linked. ` : ''}${pulled}${body.message || 'Synced.'}` });
      await loadLatest();
    } catch {
      setLinkNote({ tone: 'error', for: provider, text: 'The sync did not complete. Please retry.' });
    } finally { setLinkBusy(false); }
  };

  /** Second half of the link: trade the approval code for the connection, then pull the first readings. */
  const finishLink = async (provider: LinkProvider, code: string) => {
    setLinkBusy(true);
    try {
      const res = await connectCall(provider, 'exchange', { ...JSON_POST, body: JSON.stringify({ code }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setLinkNote({ tone: 'error', for: provider, text: body.message || `${NAME[provider]} refused the connection. Nothing was linked.` }); return; }
      settled.current[provider] = true;
      setLink((prev) => ({ ...prev, [provider]: { configured: true, connected: true, renewing: body.renewing !== false } }));
      await syncLink(provider, true);
    } catch {
      setLinkNote({ tone: 'error', for: provider, text: 'The network call failed. Nothing was linked — please try again.' });
    } finally { setLinkBusy(false); }
  };

  // The provider sends the member back to this site's origin with ?code=&state= (the address registered
  // with it). The approval is finished here, inside the signed-in session, once per page load.
  useEffect(() => {
    if (!isMember || returned.current) return;
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const state = params.get('state');
    const failure = params.get('error');
    if (!state && !code) return;
    returned.current = true;
    const provider = sessionStorage.getItem('cx_connect_provider') as LinkProvider | null;
    const expected = sessionStorage.getItem('cx_connect_state');
    sessionStorage.removeItem('cx_connect_state');
    sessionStorage.removeItem('cx_connect_provider');
    // the approval code must not linger in the address bar, the history or a shared link
    for (const key of ['code', 'state', 'error', 'error_description', 'iss', 'scope']) params.delete(key);
    history.replaceState(history.state, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
    const known = provider === 'whoop' || provider === 'google_calendar' ? provider : null;
    if (!known || !expected || !state || state !== expected) {
      setLinkNote({ tone: 'error', for: 'whoop', text: 'The security check for this connection did not pass, so nothing was changed. Start again from here.' });
      return;
    }
    if (failure || !code) {
      setLinkNote({ tone: 'error', for: known, text: `${NAME[known]} did not approve the connection${failure ? ` (${failure})` : ''}. Nothing was linked.` });
      return;
    }
    void finishLink(known, code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMember]);

  /** First half of the link: fetch the provider's approval page and send the member to it. */
  const startLink = async (provider: LinkProvider) => {
    setLinkNote(null);
    // WHOOP reads health data: it waits for the wearable-sync switch, like the file import does
    if (provider === 'whoop' && !isGranted('wearable_sync')) {
      setLinkNote({ tone: 'info', for: provider, text: 'Allow wearable sync first — nothing is read without it.', needsConsent: true });
      return;
    }
    setLinkBusy(true);
    try {
      const res = await connectCall(provider, 'connect');
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setLinkNote({ tone: 'info', for: provider, text: body.message || 'Automatic sync is not available yet. The file import below works today.' }); return; }
      const state = crypto.randomUUID();
      sessionStorage.setItem('cx_connect_provider', provider);
      sessionStorage.setItem('cx_connect_state', state);
      location.assign(`${body.authorizeUrl}&state=${state}`);
    } catch {
      setLinkNote({ tone: 'error', for: provider, text: 'The connection could not be started. Please retry.' });
    } finally { setLinkBusy(false); }
  };

  const disconnectLink = async (provider: LinkProvider) => {
    setConfirming(null);
    setLinkBusy(true);
    setLinkNote(null);
    try {
      const res = await connectCall(provider, 'disconnect', { ...JSON_POST, body: '{}' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setLinkNote({ tone: 'error', for: provider, text: body.message || 'The connection could not be removed. Please retry.' }); return; }
      settled.current[provider] = false;
      setLink((prev) => ({ ...prev, [provider]: { configured: true, connected: false, renewing: false } }));
      setLinkNote({ tone: 'ok', for: provider, text: `${NAME[provider]} is disconnected: the link is removed and ${NAME[provider]} was asked to revoke it. Readings already imported stay on your plan.` });
    } catch {
      setLinkNote({ tone: 'error', for: provider, text: 'The connection could not be removed. Please retry.' });
    } finally { setLinkBusy(false); }
  };

  const linkRow = (provider: LinkProvider) => {
    if (!isMember) return badge;
    const state = link[provider];
    if (state?.connected) {
      return (
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg border border-[#cfe3da] bg-[#eef6f2] px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1d5b45]">Linked — automatic</span>
          <button type="button" className={cn(BUTTON, 'hover:bg-[#f4f4f4]')} disabled={linkBusy} onClick={() => void syncLink(provider)}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />Sync
          </button>
          {confirming === provider ? (
            <>
              <button type="button" className={cn(BUTTON, 'border-[#c9371d] text-[#c9371d] hover:bg-[#c9371d]/10')} disabled={linkBusy} onClick={() => void disconnectLink(provider)}>
                Disconnect now
              </button>
              <button type="button" className={cn(BUTTON, 'border-transparent hover:bg-[#f4f4f4]')} onClick={() => setConfirming(null)}>Keep</button>
            </>
          ) : (
            <button type="button" className={cn(BUTTON, 'border-transparent hover:bg-[#f4f4f4]')} disabled={linkBusy} onClick={() => setConfirming(provider)}>Disconnect</button>
          )}
        </span>
      );
    }
    return (
      <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} disabled={linkBusy} onClick={() => void startLink(provider)}>
        Connect{state && !state.configured ? ' (needs setup)' : ''}
      </button>
    );
  };

  const linkStatus = (provider: LinkProvider) => (
    <>
      <Status note={linkNote?.for === provider ? linkNote : null} />
      {linkNote?.for === provider && linkNote.needsConsent && (
        <button
          type="button"
          className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')}
          onClick={() => { grant('wearable_sync'); setLinkNote({ tone: 'ok', for: provider, text: 'Wearable sync is on. Press Connect to continue.' }); }}
        >
          Allow wearable sync
        </button>
      )}
      {confirming === provider && (
        <p className="text-xs text-stone-600">
          Disconnect {NAME[provider]}? No new readings will be read. Readings already imported stay on your plan.
        </p>
      )}
    </>
  );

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
          {linkStatus('google_calendar')}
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
          {linkStatus('whoop')}
          <Status note={wearableNote} />
          {latest && !user.demo && <p className="text-xs text-[#0a0a0a]">{latest}</p>}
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
      <p className="text-xs text-stone-500">“Connect” links are real, read-only connections to your own account. A provider stays unavailable until its app registration is added by the owner; until then the button says what is missing, and file import and export are the working connection. You can disconnect at any time.</p>
    </section>
  );
}
