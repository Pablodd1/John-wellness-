/**
 * File connectors for the profile's "Connections" section — pure parsing, no network.
 *
 *   parseIcs        — a calendar export (.ics from Google, Apple or Outlook) → calendar events
 *   buildIcs        — the member's own events → an .ics file any calendar app can subscribe to
 *   parseWearableCsv — a WHOOP, Oura or similar CSV export → the latest sleep, HRV and resting heart rate
 *
 * Direct links to these services (account authorisation) are not configured in this project;
 * nothing here pretends they are.
 */
import type { CalendarEvent } from '../types';

const KINDS: [RegExp, CalendarEvent['kind']][] = [
  [/\b(ride|run|swim|lift|workout|training|gym|cycle|row|yoga|strength|interval|zone 2)\b/i, 'training'],
  [/\b(appointment|doctor|dentist|clinic|check-?up|physio|visit|lab draw|bloodwork)\b/i, 'appointment'],
  [/\b(meeting|call|sync|stand-?up|review|deadline|interview|presentation)\b/i, 'meeting'],
];

export function kindOf(title: string): CalendarEvent['kind'] {
  return KINDS.find(([re]) => re.test(title))?.[1] ?? 'personal';
}

/** iCalendar folds long lines; a line starting with a space or tab continues the previous one. */
const unfold = (text: string) => text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');

const decodeText = (value: string) => {
  let out = value;
  try { out = decodeURIComponent(out.replace(/\\n/gi, '\n')); } catch { /* plain text */ }
  return out.replace(/\\([,;\\])/g, '$1').replace(/\n/g, ', ').trim();
};

/**
 * `20260101T090000Z` → UTC instant; `20260101T090000` (no zone) → local wall time;
 * `20260101` (a whole day) or an unparseable value → null (all-day events are skipped).
 */
export function icsTime(raw: string): string | null {
  const value = raw.trim();
  if (/^\d{8}(Z)?$/.test(value)) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, zulu] = m;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}`;
  const date = zulu ? new Date(`${iso}Z`) : new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type IcsImport = { events: Omit<CalendarEvent, 'id'>[]; skipped: number };

/** Reads every timed, non-cancelled event from an .ics file. All-day events and cancelled ones are counted, not imported. */
export function parseIcs(text: string): IcsImport {
  const events: Omit<CalendarEvent, 'id'>[] = [];
  let skipped = 0;
  for (const block of unfold(text).split(/BEGIN:VEVENT/).slice(1)) {
    const body = block.split(/END:VEVENT/)[0];
    const props = new Map<string, string>();
    for (const line of body.split('\n')) {
      const at = line.indexOf(':');
      if (at < 0) continue;
      const name = line.slice(0, at).split(';')[0].trim().toUpperCase();
      if (!props.has(name)) props.set(name, line.slice(at + 1).trim());
    }
    const title = decodeText(props.get('SUMMARY') ?? props.get('DESCRIPTION') ?? '').slice(0, 120);
    const starts = props.get('DTSTART') ? icsTime(props.get('DTSTART') as string) : null;
    if (!title || !starts || props.get('STATUS')?.toUpperCase() === 'CANCELLED') { skipped++; continue; }
    events.push({ title, starts_at: starts, location: decodeText(props.get('LOCATION') ?? '').slice(0, 120) || null, kind: kindOf(title) });
  }
  return { events, skipped };
}

const pad = (n: number) => String(n).padStart(2, '0');
const icsStamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
};
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n').slice(0, 120);

/** A complete .ics file holding the given events (UTC), for Google Calendar, Apple Calendar and Outlook. */
export function buildIcs(events: Pick<CalendarEvent, 'title' | 'starts_at' | 'location'>[], calendarName = 'CuasarX plan'): string {
  const now = icsStamp(new Date().toISOString());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CuasarX Longevity By Keel//Plan//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${calendarName}`];
  for (const [i, event] of events.entries()) {
    const end = new Date(new Date(event.starts_at).getTime() + 30 * 60 * 1000).toISOString();
    lines.push('BEGIN:VEVENT', `UID:cuasarx-${i}-${now}@john-wellness.vercel.app`, `DTSTAMP:${now}`, `DTSTART:${icsStamp(event.starts_at)}`, `DTEND:${icsStamp(end)}`, `SUMMARY:${escapeText(event.title)}`);
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// ---- wearable exports ---------------------------------------------------------------------------------

/** CSV with quoted fields; the delimiter is whichever of comma, semicolon or tab heads the most columns. */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } | null {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return null;
  const split = (line: string, delimiter: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { cells.push(cell); cell = ''; } else cell += ch;
    }
    cells.push(cell);
    return cells.map((c) => c.trim());
  };
  const first = clean.split('\n')[0];
  const delimiter = [';', '\t', ','].map((d) => ({ d, n: split(first, d).length })).sort((a, b) => b.n - a.n)[0].d;
  const all = clean.split('\n').filter((l) => l.trim());
  const headers = split(all[0], delimiter).map((h) => h.toLowerCase());
  if (headers.length < 2) return null;
  return { headers, rows: all.slice(1).map((l) => split(l, delimiter)) };
}

const number = (cell: string | undefined): number | null => {
  if (!cell) return null;
  const n = Number(cell.replace(/,/g, ''));
  return cell.trim() && Number.isFinite(n) ? n : null;
};

/** The first cell in a row that parses as a calendar date. */
const rowDate = (cells: string[]): Date | null => {
  for (const cell of cells.slice(0, 6)) {
    const t = Date.parse(cell);
    if (!Number.isNaN(t)) return new Date(t);
  }
  return null;
};

export type WearableLatest = { sleep_hours: number | null; hrv_ms: number | null; rhr: number | null; recorded_at: string | null; rows: number; source: string };

const inRange = (n: number | null, low: number, high: number) => (n === null || n < low || n > high ? null : n);

/**
 * Reads the most recent sleep, HRV and resting heart rate from a CSV export. Column names are matched by meaning,
 * because every service names them differently (WHOOP: "Heart rate variability (ms)"; Oura: "rmssd_5min").
 */
export function parseWearableCsv(text: string): WearableLatest | null {
  const table = parseCsv(text);
  if (!table || !table.rows.length) return null;
  const col = (...patterns: RegExp[]) => table.headers.findIndex((h) => patterns.some((p) => p.test(h)));
  const idx = {
    date: col(/^date$/, /recorded_at|updated_at|^day$|^time/),
    hrv: col(/hrv/, /rmssd|heart rate variability/),
    rhr: col(/resting/, /hr_lowest|^average_heart_rate|^average_hr$/),
    sleepSec: col(/^total_sleep_duration$/, /sleep duration.*\((s|sec)/, /^total.*sleep.*(seconds)/),
    sleepMin: col(/^total_sleep_duration_time/, /sleep.*(min)/, /^total sleep/i),
    sleepHr: col(/sleep.*(hour|hr)/),
  };
  if ([idx.hrv, idx.rhr, idx.sleepSec, idx.sleepMin, idx.sleepHr].every((i) => i < 0)) return null;
  let best: WearableLatest | null = null;
  for (const cells of table.rows) {
    const date = idx.date >= 0 ? rowDate(cells.slice(idx.date)) : null;
    const recorded = date ? date.toISOString() : null;
    if (best && recorded && best.recorded_at && recorded <= best.recorded_at) continue;   // only the newest row counts
    const minutes = idx.sleepMin >= 0 ? inRange(number(cells[idx.sleepMin]), 120, 960) : null;
    const seconds = idx.sleepSec >= 0 ? inRange(number(cells[idx.sleepSec]), 7200, 57600) : null;
    const hours = idx.sleepHr >= 0 ? inRange(number(cells[idx.sleepHr]), 2, 16) : null;
    const sleepHours = seconds !== null ? seconds / 3600 : minutes !== null ? minutes / 60 : hours;
    const hrv = inRange(idx.hrv >= 0 ? number(cells[idx.hrv]) : null, 5, 300);
    const rhr = inRange(idx.rhr >= 0 ? number(cells[idx.rhr]) : null, 30, 150);
    if (sleepHours === null && hrv === null && rhr === null) continue;
    best = {
      sleep_hours: sleepHours !== null ? Math.round(sleepHours * 10) / 10 : null,
      hrv_ms: hrv, rhr: rhr, recorded_at: recorded,
      rows: table.rows.length,
      source: idx.hrv >= 0 && /rmssd/.test(table.headers[idx.hrv]) ? 'Oura' : idx.hrv >= 0 && /variability|\bhrv\b/.test(table.headers[idx.hrv]) ? 'WHOOP' : 'Wearable export',
    };
  }
  return best;
}
