/**
 * Vercel Serverless Function: /api/connect — OAuth links to a member's own accounts.
 *
 * Providers: WHOOP (recovery, sleep, resting heart rate, HRV) and Google Calendar
 * (read-only events). Each is fully implemented here and stays INERT until the
 * owner registers the app with the provider and adds the client settings to the
 * environment (WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET, GOOGLE_CLIENT_ID /
 * GOOGLE_CLIENT_SECRET). Without them every action answers 501 NOT_CONFIGURED —
 * the profile then shows "not configured" instead of a button that cannot work.
 *
 * Flow (no tokens in URLs, nothing stored outside the member's own rows):
 *   1. client  GET  /api/connect?provider=whoop&action=connect            (Bearer)
 *              → { authorizeUrl, redirectUri } — the redirect is this site's bare origin,
 *                the address registered with the provider; the client appends &state=<random>
 *   2. member approves on the provider's own page
 *   3. provider sends the member back to this site's origin with ?code=&state=
 *   4. client  POST /api/connect?provider=whoop&action=exchange {code}    (Bearer)
 *              → tokens are upserted into wearable_connections (owner-only RLS)
 *   5. client  POST /api/connect?provider=whoop&action=sync               (Bearer)
 *              → pulls the latest readings / events into the member's own tables
 *   6. client  POST /api/connect?provider=whoop&action=disconnect         (Bearer)
 *              → asks the provider to revoke the token, then removes the stored connection
 *
 * All provider calls use the member's stored token; every Supabase write uses the
 * member's own JWT, so row-level security scopes everything to that member.
 */
import { requireUser, unauthorized } from '../lib/api-auth.mjs';
import { forbid, isSameOrigin } from '../lib/api-guards.mjs';

const WHOOP_API = 'https://api.prod.whoop.com/developer/v2';

const PROVIDERS = {
  whoop: {
    authorizeUrl: 'https://api.prod.whoop.com/oauth/oauth2/auth',
    tokenUrl: 'https://api.prod.whoop.com/oauth/oauth2/token',
    // "offline" is what makes WHOOP issue a refresh token (its OAuth documentation: "You must request
    // the offline scope to receive a refresh token"). Without it the link would die an hour after
    // connecting, when the first access token expires.
    scope: 'read:profile read:sleep read:recovery read:cycles read:body_measurement offline',
    refreshScope: 'offline',
    idEnv: 'WHOOP_CLIENT_ID',
    secretEnv: 'WHOOP_CLIENT_SECRET',
    /** revokeUserOAuthAccess — the member's own token is withdrawn at WHOOP. */
    revoke: async (token) => (await fetch(`${WHOOP_API}/user/access`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) })).ok,
  },
  google_calendar: {
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/calendar.readonly',
    idEnv: 'GOOGLE_CLIENT_ID',
    secretEnv: 'GOOGLE_CLIENT_SECRET',
    extraAuthorize: { access_type: 'offline', prompt: 'consent' },
    revoke: async (token) => (await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10000) })).ok,
  },
};

const PROVIDER_NAMES = { whoop: 'WHOOP', google_calendar: 'Google Calendar' };
const supabase = () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
};

const json = (res, code, body) => { res.status(code).json(body); };

/**
 * The address the provider sends the member back to: this site's bare origin. It is what is
 * registered with the provider — WHOOP compares the string exactly, so it carries no path and
 * no trailing slash — and the app itself finishes the approval when the member lands on it.
 */
function siteOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!host || !/^[A-Za-z0-9.[\]:-]+$/.test(host)) return null;
  // the host says which protocol the member arrived on (Vercel always does); without it, the connection itself decides
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket?.encrypted ? 'https' : 'http')).split(',')[0].trim();
  return `${proto || 'https'}://${host}`;
}

/** The provider settings for `provider`, or null when this deployment has none. */
const configured = (provider) => {
  const p = PROVIDERS[provider];
  const id = (process.env[p.idEnv] || '').trim();
  const secret = (process.env[p.secretEnv] || '').trim();
  return id && secret ? { ...p, id, secret } : null;
};

async function rest(method, path, token) {
  const r = await fetch(path, { method, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

/** Rows as this member, through row-level security. */
async function db(token, method, path, body) {
  const s = supabase();
  if (!s) return { status: 502, data: null };
  const r = await fetch(`${s.url}/rest/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, apikey: s.key, 'Content-Type': 'application/json', Prefer: body ? 'resolution=merge-duplicates,return=representation' : 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = r.status === 204 ? [] : await r.json().catch(() => null);
  return { status: r.status, data };
}

/** One call to the provider's token endpoint; the client credentials go in the body, as both providers document. */
async function tokenRequest(p, settings, params) {
  const r = await fetch(p.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: settings.id, client_secret: settings.secret, ...params }),
    signal: AbortSignal.timeout(15000),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

const tokenRow = (data, fallbackScope) => ({
  access_token: data.access_token ? String(data.access_token) : null,
  refresh_token: data.refresh_token ? String(data.refresh_token) : null,
  expires_at: Number.isFinite(data.expires_in) ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
  scope: data.scope ? String(data.scope) : fallbackScope,
});

const own = (user, provider) => `user_id=eq.${encodeURIComponent(user.id)}&provider=eq.${provider}`;

/** The member's stored link, or null. */
async function storedLink(token, user, provider) {
  const rows = await db(token, 'GET', `wearable_connections?${own(user, provider)}&select=access_token,refresh_token,expires_at,scope,connected_at`);
  const row = Array.isArray(rows.data) ? rows.data[0] : null;
  return row && row.access_token ? row : null;
}

/**
 * The access token to call the provider with, renewing it first when it has expired.
 * WHOOP rotates the pair on every refresh ("the refresh token from the refresh response is now
 * the valid refresh token"), so the new pair is written back — otherwise the second refresh
 * would be refused and the link would look connected while every sync fails.
 */
async function liveToken(token, user, provider, p, settings, row) {
  if (row.expires_at && new Date(row.expires_at) > new Date(Date.now() + 60 * 1000)) return { access: row.access_token };
  if (!row.refresh_token) return { access: null };        // linked without a renewal token: only connecting again helps
  const { status, data } = await tokenRequest(p, settings, { grant_type: 'refresh_token', refresh_token: row.refresh_token, ...(p.refreshScope ? { scope: p.refreshScope } : {}) });
  if (!data.access_token) return { access: null, status };
  const renewed = tokenRow(data, row.scope);
  const up = await db(token, 'POST', 'wearable_connections', { user_id: user.id, provider, ...renewed, refresh_token: renewed.refresh_token ?? row.refresh_token, connected_at: row.connected_at });
  if (up.status >= 400) return { access: null, status: up.status };
  return { access: renewed.access_token };
}

const num = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null; };

/** WHOOP documents the recovery score as a percentage from 0 to 100 (older payloads carried a fraction). */
export function recoveryPercent(v) {
  const n = num(v);
  if (n === null) return null;
  return Math.min(100, Math.max(0, Number.isInteger(n) ? n : Math.round(n * 100)));
}

/** The newest record that has a score: a new band's latest day can still be PENDING_SCORE or UNSCORABLE. */
export function newestScored(records) {
  return (Array.isArray(records) ? records : []).find((r) => r && r.score && typeof r.score === 'object'
    && r.score_state !== 'PENDING_SCORE' && r.score_state !== 'UNSCORABLE') ?? null;
}

/**
 * The latest WHOOP sleep and recovery mapped into this app's health_readings metric names.
 * Each reading carries the time WHOOP recorded it, which is also what keeps a repeated sync
 * from saving the same night twice.
 */
export function mapWhoop(sleepRecord, recoveryRecord) {
  const sleepAt = sleepRecord?.start ?? null;
  const recoveryAt = recoveryRecord?.created_at ?? sleepAt;      // a recovery belongs to the sleep it follows
  const stage = sleepRecord?.score?.stage_summary ?? {};
  const slept = ['total_light_sleep_time_milli', 'total_slow_wave_sleep_time_milli', 'total_rem_sleep_time_milli'].map((k) => num(stage[k]));
  const inBed = num(stage.total_in_bed_time_milli);
  const awake = Math.max(0, num(stage.total_awake_time_milli) ?? 0);
  // time asleep is the sum of the stages when WHOOP breaks them down, otherwise time in bed minus time awake
  const ms = slept.every((x) => x !== null) ? slept.reduce((a, b) => a + b, 0) : inBed !== null && inBed > 0 ? inBed - awake : null;
  const sleepHours = ms !== null && ms > 0 ? Math.max(0, Math.round((ms / 3600000) * 10) / 10) : null;
  const recovery = recoveryRecord?.score ?? {};
  const hrv = num(recovery.hrv_rmssd_milli);
  const rhr = num(recovery.resting_heart_rate);
  const percent = recoveryPercent(recovery.recovery_score);
  const reading = (metric, value, unit, at) => (value !== null && at ? { metric, value, unit, source: 'WHOOP', recorded_at: at } : null);
  return {
    recorded_at: [sleepAt, recoveryRecord?.created_at].filter(Boolean).sort().pop() ?? null,
    readings: [
      reading('sleep_hours', sleepHours, 'h', sleepAt),
      reading('hrv_ms', hrv === null ? null : Math.round(hrv), 'ms', recoveryAt),
      reading('resting_hr', rhr === null ? null : Math.round(rhr), 'bpm', recoveryAt),
      reading('readiness', percent, '%', recoveryAt),
    ].filter(Boolean),
  };
}

const LABEL = {
  sleep_hours: (v) => `Sleep ${v} h`,
  hrv_ms: (v) => `HRV ${v} ms`,
  resting_hr: (v) => `Resting heart rate ${v} bpm`,
  readiness: (v) => `Readiness ${v}%`,
};

/** One Google Calendar event → this app's calendar_events row, or null when it is not worth importing. */
export function mapCalendarEvent(event) {
  const title = String(event.summary || '').trim().slice(0, 120);
  const start = event.start?.dateTime || null;
  if (!title || !start) return null;
  const kind = /\b(ride|run|swim|lift|workout|training|gym|sprint|session)\b/i.test(title) ? 'training'
    : /\b(appointment|doctor|dentist|clinic|check-?up|physio|visit|lab)\b/i.test(title) ? 'appointment'
    : /\b(meeting|call|sync|stand-?up|review|interview)\b/i.test(title) ? 'meeting' : 'personal';
  return { title, starts_at: start, location: event.location ? String(event.location).slice(0, 120) : null, kind };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const user = await requireUser(req);
  if (!user) { unauthorized(res); return; }
  if (req.method === 'POST' && !isSameOrigin(req)) { forbid(res, 'FORBIDDEN_ORIGIN', 'This route answers the Keel site only.'); return; }

  const provider = String(req.query.provider || '');
  const action = String(req.query.action || '');
  const p = PROVIDERS[provider];
  if (!p || !action) { json(res, 400, { error: 'INVALID_REQUEST', message: 'provider (whoop | google_calendar) and action are required.' }); return; }

  const token = (req.headers.authorization || '').slice(7);
  const settings = configured(provider);
  const name = PROVIDER_NAMES[provider];
  const notConfigured = () => json(res, 501, { error: 'NOT_CONFIGURED', message: `${name} automatic sync is not set up on this deployment yet. The owner registers the app with ${name} and adds its settings; file import works today.` });

  if (action === 'status') {
    const row = await storedLink(token, user, provider);
    json(res, 200, { provider, name, configured: Boolean(settings), connected: Boolean(row), connected_at: row?.connected_at ?? null, renewing: Boolean(row?.refresh_token) });
    return;
  }

  if (action === 'connect') {
    if (!settings) { notConfigured(); return; }
    const origin = siteOrigin(req);
    if (!origin) { json(res, 400, { error: 'INVALID_REQUEST', message: 'This request does not name the site.' }); return; }
    const authorize = new URL(p.authorizeUrl);
    authorize.searchParams.set('client_id', settings.id);
    authorize.searchParams.set('redirect_uri', origin);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('scope', p.scope);
    for (const [k, v] of Object.entries(p.extraAuthorize || {})) authorize.searchParams.set(k, v);
    json(res, 200, { authorizeUrl: authorize.toString(), redirectUri: origin });
    return;
  }

  if (action === 'exchange') {
    if (!settings) { notConfigured(); return; }
    const origin = siteOrigin(req);
    let body = req.body ?? {};
    try { body = typeof body === 'string' ? JSON.parse(body) : body; } catch { body = {}; }
    const code = String(body.code || '').slice(0, 512);
    if (!code || !origin) {
      json(res, 400, { error: 'INVALID_REQUEST', message: 'code is required.' });
      return;
    }
    const { status, data } = await tokenRequest(p, settings, { grant_type: 'authorization_code', code, redirect_uri: origin });
    if (!data.access_token) { json(res, 502, { error: 'EXCHANGE_FAILED', message: `The provider refused the connection (token request failed ${status}). Nothing was stored.` }); return; }
    const tokens = tokenRow(data, p.scope);
    const up = await db(token, 'POST', 'wearable_connections', { user_id: user.id, provider, ...tokens, connected_at: new Date().toISOString() });
    if (up.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'The connection was approved but could not be saved. Please retry.' }); return; }
    json(res, 200, { ok: true, provider, connected: true, renewing: Boolean(tokens.refresh_token) });
    return;
  }

  if (action === 'disconnect') {
    const row = await storedLink(token, user, provider);
    if (!row) { json(res, 200, { ok: true, provider, connected: false, revoked: true }); return; }
    // best effort: a provider that cannot be reached must not keep a link the member asked to remove
    const revoked = p.revoke ? await p.revoke(row.access_token).catch(() => false) : null;
    const del = await db(token, 'DELETE', `wearable_connections?${own(user, provider)}`);
    if (del.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'The connection could not be removed. Please retry.' }); return; }
    json(res, 200, { ok: true, provider, connected: false, revoked: revoked !== false });
    return;
  }

  if (action === 'sync') {
    const row = await storedLink(token, user, provider);
    if (!row) { json(res, 400, { error: 'NOT_CONNECTED', message: `Connect ${name} first.` }); return; }
    if (!settings) { notConfigured(); return; }
    const linkExpired = () => json(res, 409, { error: 'LINK_EXPIRED', message: `${name} no longer accepts this link — it may have expired or been revoked. Disconnect and connect it again.` });
    const live = await liveToken(token, user, provider, p, settings, row);
    if (!live.access) { linkExpired(); return; }
    try {
      if (provider === 'whoop') {
        const [sleep, recovery] = await Promise.all([
          rest('GET', `${WHOOP_API}/activity/sleep?limit=7`, live.access),
          rest('GET', `${WHOOP_API}/recovery?limit=7`, live.access),
        ]);
        const mapped = mapWhoop(newestScored(sleep.records), newestScored(recovery.records));
        if (!mapped.readings.length) { json(res, 200, { ok: true, imported: 0, readings: [], message: 'WHOOP has no scored sleep or recovery yet. Wear the band for a night, then sync again.' }); return; }
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const existing = await db(token, 'GET', `health_readings?user_id=eq.${encodeURIComponent(user.id)}&source=eq.WHOOP&recorded_at=gte.${encodeURIComponent(since)}&select=metric,recorded_at&limit=2000`);
        const have = new Set((Array.isArray(existing.data) ? existing.data : []).map((r) => `${r.metric}|${Date.parse(r.recorded_at)}`));
        const fresh = mapped.readings.filter((r) => !have.has(`${r.metric}|${Date.parse(r.recorded_at)}`));
        if (!fresh.length) { json(res, 200, { ok: true, imported: 0, readings: mapped.readings.map((r) => LABEL[r.metric](r.value)), latest: Object.fromEntries(mapped.readings.map((r) => [r.metric, r.value])), recorded_at: mapped.recorded_at, message: 'Your latest WHOOP readings are already in your plan.' }); return; }
        const ins = await db(token, 'POST', 'health_readings', fresh.map((r) => ({ user_id: user.id, ...r })));
        if (ins.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'Readings arrived but could not be saved. Please retry.' }); return; }
        json(res, 200, {
          ok: true, imported: fresh.length,
          readings: mapped.readings.map((r) => LABEL[r.metric](r.value)),
          latest: Object.fromEntries(mapped.readings.map((r) => [r.metric, r.value])),
          recorded_at: mapped.recorded_at,
          message: `${fresh.length} new reading${fresh.length === 1 ? '' : 's'} saved to your account.`,
        });
        return;
      }
      // google_calendar: read-only events for the next 7 days → the member's calendar
      const now = new Date();
      const min = now.toISOString();
      const max = new Date(now.getTime() + 7 * 86400000).toISOString();
      const cal = await rest('GET', `https://www.googleapis.com/calendar/v3/primary/events?timeMin=${encodeURIComponent(min)}&timeMax=${encodeURIComponent(max)}&singleEvents=true&orderBy=startTime&maxResults=25`, live.access);
      const mine = await db(token, 'GET', `calendar_events?user_id=eq.${encodeURIComponent(user.id)}&starts_at=gte.${encodeURIComponent(min)}&select=title,starts_at`);
      const have = new Set((mine.data || []).map((e) => `${e.title}|${e.starts_at}`));
      const rowsIn = (cal.items || []).map(mapCalendarEvent).filter(Boolean).filter((e) => !have.has(`${e.title}|${e.starts_at}`));
      if (!rowsIn.length) { json(res, 200, { ok: true, imported: 0, message: 'No new events in the next 7 days.' }); return; }
      const ins = await db(token, 'POST', 'calendar_events', rowsIn.map((e) => ({ user_id: user.id, ...e })));
      if (ins.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'Events arrived but could not be saved. Please retry.' }); return; }
      json(res, 200, { ok: true, imported: rowsIn.length, message: `Imported ${rowsIn.length} event${rowsIn.length === 1 ? '' : 's'} from Google Calendar (next 7 days).` });
    } catch (e) {
      if (e.status === 401 || e.status === 403) { linkExpired(); return; }
      json(res, 502, { error: 'SYNC_FAILED', message: `The provider did not answer as expected (${String(e.message || e).slice(0, 80)}). The connection is still stored; try Sync again.` });
    }
    return;
  }

  json(res, 400, { error: 'INVALID_REQUEST', message: 'Unknown action.' });
}
