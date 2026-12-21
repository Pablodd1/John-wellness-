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
 *   1. client  GET  /api/connect?provider=whoop&action=connect&redirectUri=…   (Bearer)
 *              → { authorizeUrl } (the client appends &state=<random> itself)
 *   2. member approves on the provider's own page
 *   3. provider redirects to /connections/callback.html (a static page)
 *   4. page    POST /api/connect?provider=whoop&action=exchange {code, redirectUri} (Bearer)
 *              → tokens are upserted into wearable_connections (owner-only RLS)
 *   5. client  POST /api/connect?provider=whoop&action=sync   (Bearer)
 *              → pulls the latest readings / events into the member's own tables
 *
 * All provider calls use the member's stored token; every Supabase write uses the
 * member's own JWT, so row-level security scopes everything to that member.
 */
import { requireUser, unauthorized } from '../lib/api-auth.mjs';
import { forbid, isSameOrigin } from '../lib/api-guards.mjs';

const PROVIDERS = {
  whoop: {
    authorizeUrl: 'https://api.prod.whoop.com/oauth/oauth2/auth',
    tokenUrl: 'https://api.prod.whoop.com/oauth/oauth2/token',
    scope: 'read:profile read:sleep read:recovery read:cycles read:body_measurement',
    idEnv: 'WHOOP_CLIENT_ID',
    secretEnv: 'WHOOP_CLIENT_SECRET',
  },
  google_calendar: {
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/calendar.readonly',
    idEnv: 'GOOGLE_CLIENT_ID',
    secretEnv: 'GOOGLE_CLIENT_SECRET',
    extraAuthorize: { access_type: 'offline', prompt: 'consent' },
  },
};

const PROVIDER_NAMES = { whoop: 'WHOOP', google_calendar: 'Google Calendar' };
const supabase = () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
};

const json = (res, code, body) => { res.status(code).json(body); };

/** The redirect must be this very site's /connections/callback.html — never another host. */
function sameSiteRedirect(req, redirectUri) {
  try {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return Boolean(host) && new URL(redirectUri).host === host && new URL(redirectUri).pathname === '/connections/callback.html';
  } catch {
    return false;
  }
}

/** The provider settings for `provider`, or null when this deployment has none. */
const configured = (provider) => {
  const p = PROVIDERS[provider];
  const id = (process.env[p.idEnv] || '').trim();
  const secret = (process.env[p.secretEnv] || '').trim();
  return id && secret ? { ...p, id, secret } : null;
};

async function rest(method, path, token, init) {
  const r = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(init?.headers || {}) }, ...init, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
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

/** Exchange an authorization code for tokens, following the provider's exact token endpoint. */
async function exchangeCode(p, code, redirectUri) {
  const r = await fetch(p.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code,
      client_id: p.id, client_secret: p.secret, redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) return { error: `token request failed (${r.status})` };
  return {
    access_token: String(data.access_token),
    refresh_token: data.refresh_token ? String(data.refresh_token) : null,
    expires_at: Number.isFinite(data.expires_in) ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : null,
    scope: data.scope ? String(data.scope) : p.scope,
  };
}

async function freshToken(token, row) {
  if (row.expires_at && new Date(row.expires_at) > new Date(Date.now() + 60 * 1000)) return row.access_token;
  if (!row.refresh_token) return row.access_token;
  const r = await fetch(row.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: row.refresh_token, client_id: row.id, client_secret: row.secret }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) return row.access_token;             // the old token may still work
  return String(data.access_token);
}

/** The latest WHOOP readings mapped into this app's health_readings metric names. */
export function mapWhoop(sleepRecord, recoveryRecord) {
  const at = (r) => (r?.start ?? r?.created_at ?? null);
  const recorded = at(sleepRecord) ?? at(recoveryRecord) ?? new Date().toISOString();
  const stage = sleepRecord?.score?.stage_summary;
  const inBed = Number(stage?.total_in_bed_time_milli);
  const awake = Number(stage?.total_awake_time_milli) || 0;
  const sleepHours = Number.isFinite(inBed) && inBed > 0 ? Math.max(0, (inBed - awake) / 3600000) : null;
  const recovery = recoveryRecord?.score ?? {};
  return {
    recorded_at: recorded,
    readings: [
      sleepHours !== null ? { metric: 'sleep_hours', value: Math.round(sleepHours * 10) / 10, unit: 'h', source: 'WHOOP', recorded_at: recorded } : null,
      Number.isFinite(Number(recovery.hrv_rmssd_milli)) ? { metric: 'hrv_ms', value: Math.round(Number(recovery.hrv_rmssd_milli)), unit: 'ms', source: 'WHOOP', recorded_at: recorded } : null,
      Number.isFinite(Number(recovery.resting_heart_rate)) ? { metric: 'resting_hr', value: Math.round(Number(recovery.resting_heart_rate)), unit: 'bpm', source: 'WHOOP', recorded_at: recorded } : null,
      Number.isFinite(Number(recovery.recovery_score)) ? { metric: 'readiness', value: Math.round(Number(recovery.recovery_score) * 100), unit: '%', source: 'WHOOP', recorded_at: recorded } : null,
    ].filter(Boolean),
  };
}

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

  if (action === 'status') {
    const rows = await db(token, 'GET', `wearable_connections?user_id=eq.${encodeURIComponent(user.id)}&provider=eq.${provider}&select=connected_at,expires_at,scope`);
    const row = Array.isArray(rows.data) ? rows.data[0] : null;
    json(res, 200, {
      provider,
      name: PROVIDER_NAMES[provider],
      configured: Boolean(settings),
      connected: Boolean(row),
      connected_at: row?.connected_at ?? null,
    });
    return;
  }

  if (action === 'connect') {
    if (!settings) {
      json(res, 501, { error: 'NOT_CONFIGURED', message: `${PROVIDER_NAMES[provider]} automatic sync is not set up on this deployment yet. The owner registers the app with ${PROVIDER_NAMES[provider]} and adds its settings; file import works today.` });
      return;
    }
    const redirectUri = String(req.query.redirectUri || '');
    if (!sameSiteRedirect(req, redirectUri)) {
      json(res, 400, { error: 'INVALID_REDIRECT', message: 'The redirect must be /connections/callback.html on this site.' });
      return;
    }
    const authorize = new URL(p.authorizeUrl);
    authorize.searchParams.set('client_id', settings.id);
    authorize.searchParams.set('redirect_uri', redirectUri);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('scope', p.scope);
    for (const [k, v] of Object.entries(p.extraAuthorize || {})) authorize.searchParams.set(k, v);
    json(res, 200, { authorizeUrl: authorize.toString() });
    return;
  }

  if (action === 'exchange') {
    if (!settings) { json(res, 501, { error: 'NOT_CONFIGURED', message: `${PROVIDER_NAMES[provider]} automatic sync is not set up on this deployment yet.` }); return; }
    let body = req.body ?? {};
    try { body = typeof body === 'string' ? JSON.parse(body) : body; } catch { body = {}; }
    const code = String(body.code || '').slice(0, 512);
    const redirectUri = String(body.redirectUri || '');
    if (!code || !sameSiteRedirect(req, redirectUri)) {
      json(res, 400, { error: 'INVALID_REQUEST', message: 'code and redirectUri are required.' });
      return;
    }
    const tokens = await exchangeCode(settings, code, redirectUri);
    if (tokens.error) { json(res, 502, { error: 'EXCHANGE_FAILED', message: `The provider refused the connection (${tokens.error}). Nothing was stored.` }); return; }
    const up = await db(token, 'POST', 'wearable_connections', {
      user_id: user.id, provider, access_token: tokens.access_token, refresh_token: tokens.refresh_token,
      expires_at: tokens.expires_at, scope: tokens.scope, connected_at: new Date().toISOString(),
    });
    if (up.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'The connection was approved but could not be saved. Please retry.' }); return; }
    json(res, 200, { ok: true, provider, connected: true });
    return;
  }

  if (action === 'sync') {
    const rows = await db(token, 'GET', `wearable_connections?user_id=eq.${encodeURIComponent(user.id)}&provider=eq.${provider}&select=access_token,refresh_token,expires_at,scope`);
    const row = Array.isArray(rows.data) ? rows.data[0] : null;
    if (!row) { json(res, 400, { error: 'NOT_CONNECTED', message: `Connect ${PROVIDER_NAMES[provider]} first.` }); return; }
    if (!settings) { json(res, 501, { error: 'NOT_CONFIGURED', message: `${PROVIDER_NAMES[provider]} automatic sync is not set up on this deployment yet.` }); return; }
    const access = await freshToken({ ...row, tokenUrl: p.tokenUrl, id: settings.id, secret: settings.secret }, row);
    try {
      if (provider === 'whoop') {
        const base = 'https://api.prod.whoop.com/developer/v2';
        const sleep = await rest('GET', `${base}/activity/sleep?limit=1`, access);
        const recovery = await rest('GET', `${base}/recovery?limit=1`, access);
        const mapped = mapWhoop(sleep.records?.[0], recovery.records?.[0]);
        if (!mapped.readings.length) { json(res, 200, { ok: true, imported: 0, message: 'WHOOP has no scored readings for the latest day yet.' }); return; }
        const existing = await db(token, 'GET', `health_readings?user_id=eq.${encodeURIComponent(user.id)}&source=eq.WHOOP&recorded_at=eq.${encodeURIComponent(mapped.recorded_at)}&select=metric`);
        const have = new Set((existing.data || []).map((r) => r.metric));
        const fresh = mapped.readings.filter((r) => !have.has(r.metric));
        if (!fresh.length) { json(res, 200, { ok: true, imported: 0, message: 'The latest WHOOP readings are already in your plan.' }); return; }
        const ins = await db(token, 'POST', 'health_readings', fresh.map((r) => ({ user_id: user.id, ...r })));
        if (ins.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'Readings arrived but could not be saved. Please retry.' }); return; }
        json(res, 200, { ok: true, imported: fresh.length, readings: fresh.map((r) => `${r.metric} ${r.value}${r.unit === 'bpm' ? ' bpm' : ' ' + r.unit}`), recorded_at: mapped.recorded_at });
        return;
      }
      // google_calendar: read-only events for the next 7 days → the member's calendar
      const now = new Date();
      const min = now.toISOString();
      const max = new Date(now.getTime() + 7 * 86400000).toISOString();
      const cal = await rest('GET', `https://www.googleapis.com/calendar/v3/primary/events?timeMin=${encodeURIComponent(min)}&timeMax=${encodeURIComponent(max)}&singleEvents=true&orderBy=startTime&maxResults=25`, access);
      const mine = await db(token, 'GET', `calendar_events?user_id=eq.${encodeURIComponent(user.id)}&starts_at=gte.${encodeURIComponent(min)}&select=title,starts_at`);
      const have = new Set((mine.data || []).map((e) => `${e.title}|${e.starts_at}`));
      const rowsIn = (cal.items || []).map(mapCalendarEvent).filter(Boolean).filter((e) => !have.has(`${e.title}|${e.starts_at}`));
      if (!rowsIn.length) { json(res, 200, { ok: true, imported: 0, message: 'No new events in the next 7 days.' }); return; }
      const ins = await db(token, 'POST', 'calendar_events', rowsIn.map((e) => ({ user_id: user.id, ...e })));
      if (ins.status >= 400) { json(res, 502, { error: 'STORE_FAILED', message: 'Events arrived but could not be saved. Please retry.' }); return; }
      json(res, 200, { ok: true, imported: rowsIn.length, message: `Imported ${rowsIn.length} event${rowsIn.length === 1 ? '' : 's'} from Google Calendar (next 7 days).` });
    } catch (e) {
      json(res, 502, { error: 'SYNC_FAILED', message: `The provider did not answer as expected (${String(e.message || e).slice(0, 80)}). The connection is still stored; try Sync again.` });
    }
    return;
  }

  json(res, 400, { error: 'INVALID_REQUEST', message: 'Unknown action.' });
}
