import { test } from 'node:test';
import assert from 'node:assert/strict';
import connect, { mapCalendarEvent, mapWhoop, newestScored, recoveryPercent } from '../api/connect.js';

type Res = { code: number; headers: Record<string, string>; body: unknown };
function mockRes(): { res: Record<string, unknown> & ((...a: unknown[]) => unknown); out: Res } {
  const out: Res = { code: 0, headers: {}, body: null };
  const res: Record<string, unknown> = {
    setHeader: (k: string, v: string) => { out.headers[k.toLowerCase()] = v; },
    status: (code: number) => { out.code = code; return res; },
    json: (body: unknown) => { out.body = body; return res; },
  };
  return { res: res as never, out };
}

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'john@example.com' };
const SITE = 'https://john-wellness.vercel.app';
// the headers Vercel sends: the host the member is on, and the protocol
const SIGNED = { method: 'GET', headers: { authorization: `Bearer member-token`, host: 'john-wellness.vercel.app', 'x-forwarded-proto': 'https' } as Record<string, string>, query: {} as Record<string, unknown> };
const POST = (query: Record<string, unknown>, body: unknown) => ({ ...SIGNED, method: 'POST', body: JSON.stringify(body), headers: { ...SIGNED.headers, 'content-type': 'application/json', origin: SITE }, socket: { remoteAddress: '203.0.113.9' }, query });

type Route = { match: RegExp; reply: (url: string, init?: RequestInit) => { status: number; body: unknown } };
/** Replaces fetch; the supabase env points at a URL the stub recognises. */
function stubHttp(routes0: Route[], log: { url: string; init?: RequestInit }[] = []) {
  const realFetch = globalThis.fetch;
  const saved = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY, wId: process.env.WHOOP_CLIENT_ID, wSec: process.env.WHOOP_CLIENT_SECRET, gId: process.env.GOOGLE_CLIENT_ID, gSec: process.env.GOOGLE_CLIENT_SECRET };
  process.env.SUPABASE_URL = 'https://db.example';
  process.env.SUPABASE_ANON_KEY = 'anon-key-test';
  delete process.env.WHOOP_CLIENT_ID; delete process.env.WHOOP_CLIENT_SECRET;
  delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET;
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    log.push({ url: String(url), init });
    const routes = [{ match: /db[.]example[/]auth[/]v1[/]user/, reply: () => ({ status: 200, body: USER }) }, ...routes0];
    const hit = routes.find((r) => r.match.test(String(url)));
    if (!hit) return new Response('no stub', { status: 500 });
    const out = hit.reply(String(url), init);
    return new Response(JSON.stringify(out.body), { status: out.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = realFetch;
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  };
}

async function call(req: Record<string, unknown>) {
  const { res, out } = mockRes();
  await connect(req as never, res as never);
  return out;
}

const form = (init?: RequestInit) => new URLSearchParams(String(init?.body));

/** WHOOP's own response samples, from its API reference. */
const DOC_SLEEP = {
  id: 'ecfc6a15-4661-442f-9a4f-160dd7afae8', cycle_id: 93845, start: '2022-04-24T02:25:44.774Z', end: '2022-04-24T10:25:44.774Z', score_state: 'SCORED',
  score: { stage_summary: { total_in_bed_time_milli: 30272735, total_awake_time_milli: 1403507, total_no_data_time_milli: 0, total_light_sleep_time_milli: 14905851, total_slow_wave_sleep_time_milli: 6630370, total_rem_sleep_time_milli: 5879573, sleep_cycle_count: 3, disturbance_count: 12 }, sleep_performance_percentage: 98 },
};
const DOC_RECOVERY = {
  cycle_id: 93845, sleep_id: '123e4567-e89b-12d3-a456-426614174000', user_id: 10129, created_at: '2022-04-24T11:25:44.774Z', score_state: 'SCORED',
  score: { user_calibrating: false, recovery_score: 44, resting_heart_rate: 64, hrv_rmssd_milli: 31.813562, spo2_percentage: 95.6875, skin_temp_celsius: 33.7 },
};

test('api/connect — the gate answers 401 without a member token, and 405 for other methods', async () => {
  assert.equal((await call({ method: 'GET', headers: { host: 'x' }, query: { provider: 'whoop', action: 'status' } })).code, 401);
  assert.equal((await call({ method: 'DELETE', headers: SIGNED.headers, query: { provider: 'whoop', action: 'status' } })).code, 405);
});

test('api/connect — status reports honestly: not configured, not connected (with WHOOP settings absent)', async () => {
  const restore = stubHttp([{ match: /db\.example.*wearable_connections/, reply: () => ({ status: 200, body: [] }) }]);
  try {
    const out = await call({ ...SIGNED, query: { provider: 'whoop', action: 'status' } });
    assert.equal(out.code, 200);
    assert.deepEqual(out.body, { provider: 'whoop', name: 'WHOOP', configured: false, connected: false, connected_at: null, renewing: false });
    const unknown = await call({ ...SIGNED, query: { provider: 'strava', action: 'status' } });
    assert.equal(unknown.code, 400, 'an unknown provider is refused, not guessed');
  } finally { restore(); }
});

test('api/connect — connect returns WHOOP’s authorize URL with the site origin as redirect and the offline scope', async () => {
  const restore = stubHttp([]);
  try {
    const off = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect' } });
    assert.equal(off.code, 501);
    assert.equal((off.body as { error: string }).error, 'NOT_CONFIGURED');
    process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
    const on = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect' } });
    assert.equal(on.code, 200);
    const body = on.body as { authorizeUrl: string; redirectUri: string };
    const url = new URL(body.authorizeUrl);
    assert.equal(url.origin + url.pathname, 'https://api.prod.whoop.com/oauth/oauth2/auth');
    assert.equal(url.searchParams.get('client_id'), 'wh-id');
    // the bare origin is the address registered on the WHOOP app; WHOOP matches it as an exact string
    assert.equal(url.searchParams.get('redirect_uri'), SITE);
    assert.equal(body.redirectUri, SITE);
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.deepEqual((url.searchParams.get('scope') as string).split(' '), ['read:profile', 'read:sleep', 'read:recovery', 'read:cycles', 'read:body_measurement', 'offline']);
    // a redirect the client may try to put in the URL is never honoured
    const evil = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect', redirectUri: 'https://evil.example/callback' } });
    assert.equal(new URL((evil.body as { authorizeUrl: string }).authorizeUrl).searchParams.get('redirect_uri'), SITE);
    // the host and protocol the request arrived on are the redirect, behind a proxy as on Vercel
    const local = await call({ ...SIGNED, headers: { ...SIGNED.headers, 'x-forwarded-host': '127.0.0.1:4173', 'x-forwarded-proto': 'http' }, query: { provider: 'whoop', action: 'connect' } });
    assert.equal(new URL((local.body as { authorizeUrl: string }).authorizeUrl).searchParams.get('redirect_uri'), 'http://127.0.0.1:4173');
    // with no protocol stated, a plain connection is http (a server behind TLS termination always states it)
    const plain = await call({ ...SIGNED, headers: { ...SIGNED.headers, 'x-forwarded-proto': '' }, query: { provider: 'whoop', action: 'connect' } });
    assert.equal(new URL((plain.body as { authorizeUrl: string }).authorizeUrl).searchParams.get('redirect_uri'), 'http://john-wellness.vercel.app');
  } finally { restore(); }
});

test('api/connect — exchange stores the tokens on the member’s own row', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /api\.prod\.whoop\.com\/oauth\/oauth2\/token/, reply: (_u, init) => {
        assert.equal(form(init).get('grant_type'), 'authorization_code');
        // a code that was already used, or never issued, is refused by the provider
        if (form(init).get('code') !== 'auth-code-1') return { status: 400, body: { error: 'invalid_grant' } };
        return { status: 200, body: { access_token: 'whoop-at', refresh_token: 'whoop-rt', expires_in: 3600, token_type: 'bearer', scope: 'read:profile offline' } };
      } },
    { match: /db\.example.*rest\/v1\/wearable_connections/, reply: (url) => ({ status: 201, body: [{ id: 'row-1' }], url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'exchange' }, { code: 'auth-code-1', redirectUri: 'https://evil.example/callback' }));
    assert.equal(out.code, 200);
    assert.deepEqual(out.body, { ok: true, provider: 'whoop', connected: true, renewing: true });
    const tokenCall = log.find((l) => /oauth2\/token/.test(l.url))!;
    const sent = form(tokenCall.init);
    assert.equal(sent.get('code'), 'auth-code-1');
    assert.equal(sent.get('redirect_uri'), SITE, 'the redirect is the site origin, never a value from the request body');
    assert.equal(sent.get('client_secret'), 'wh-secret');
    const store = log.find((l) => /rest\/v1\/wearable_connections/.test(l.url))!;
    const row = JSON.parse(String(store.init?.body));
    assert.equal(row.user_id, USER.id, 'the row belongs to the member');
    assert.equal(row.access_token, 'whoop-at');
    assert.equal(row.refresh_token, 'whoop-rt');
    assert.equal(row.scope, 'read:profile offline');
    assert.ok(Math.abs(Date.parse(row.expires_at) - (Date.now() + 3600_000)) < 5000, 'the expiry comes from the provider');
    const auth = (store.init?.headers as Record<string, string>).Authorization;
    assert.equal(auth, 'Bearer member-token', 'rows are written with the member’s own token, under row-level security');
    // a refused code stores nothing
    const refused = await call(POST({ provider: 'whoop', action: 'exchange' }, { code: 'used-or-forged' }));
    assert.equal(refused.code, 502);
    assert.equal((refused.body as { error: string }).error, 'EXCHANGE_FAILED');
  } finally { restore(); }
});

test('api/connect — a WHOOP sync maps the latest recovery and sleep and skips duplicates', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?.*select=access_token/, reply: () => ({ status: 200, body: [{ access_token: 'whoop-at', refresh_token: 'rt', expires_at: new Date(Date.now() + 3600_000).toISOString(), scope: 'x' }] }) },
    { match: /developer\/v2\/activity\/sleep/, reply: () => ({ status: 200, body: { records: [{ start: '2026-12-20T23:30:00.000Z', score: { stage_summary: { total_in_bed_time_milli: 28_000_000, total_awake_time_milli: 3_000_000 }, sleep_performance_percentage: 92 } }] } }) },
    { match: /developer\/v2\/recovery/, reply: () => ({ status: 200, body: { records: [{ created_at: '2026-12-21T12:00:00.000Z', score: { recovery_score: 0.72, resting_heart_rate: 51, hrv_rmssd_milli: 61 } }] } }) },
    { match: /rest\/v1\/health_readings\?.*select=metric/, reply: () => ({ status: 200, body: [{ metric: 'hrv_ms', recorded_at: '2026-12-21T12:00:00+00:00' }] }) },
    { match: /rest\/v1\/health_readings$/, reply: (url, init) => ({ status: 201, body: JSON.parse(String(init?.body)), url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'sync' }, {}));
    assert.equal(out.code, 200);
    const body = out.body as { imported: number; readings: string[]; latest: Record<string, number>; message: string };
    assert.equal(body.imported, 3, 'sleep, resting heart rate and readiness; the HRV row already existed');
    assert.deepEqual(body.readings, ['Sleep 6.9 h', 'HRV 61 ms', 'Resting heart rate 51 bpm', 'Readiness 72%']);
    assert.deepEqual(body.latest, { sleep_hours: 6.9, hrv_ms: 61, resting_hr: 51, readiness: 72 });
    assert.equal(body.message, '3 new readings saved to your account.');
    assert.ok(!log.some((l) => /oauth2\/token/.test(l.url)), 'a token that is still valid is not refreshed');
    const insert = log.find((l) => /rest\/v1\/health_readings$/.test(l.url))!;
    const rows = JSON.parse(String(insert.init?.body)) as { metric: string; source: string; user_id: string; recorded_at: string }[];
    assert.deepEqual(rows.map((r) => r.metric), ['sleep_hours', 'resting_hr', 'readiness']);
    assert.ok(rows.every((r) => r.source === 'WHOOP' && r.user_id === USER.id));
    assert.equal(rows[0].recorded_at, '2026-12-20T23:30:00.000Z', 'the sleep reading carries the time the sleep started');
    assert.ok(rows.slice(1).every((r) => r.recorded_at === '2026-12-21T12:00:00.000Z'), 'recovery readings carry the time WHOOP recorded them');
  } finally { restore(); }
});

test('api/connect — the newest SCORED night is used when the latest day is still pending', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?.*select=access_token/, reply: () => ({ status: 200, body: [{ access_token: 'whoop-at', refresh_token: 'rt', expires_at: new Date(Date.now() + 3600_000).toISOString(), scope: 'x' }] }) },
    { match: /developer\/v2\/activity\/sleep/, reply: () => ({ status: 200, body: { records: [{ start: '2026-12-21T23:30:00.000Z', score_state: 'PENDING_SCORE', score: null }, DOC_SLEEP] } }) },
    { match: /developer\/v2\/recovery/, reply: () => ({ status: 200, body: { records: [{ created_at: '2022-04-25T11:25:44.774Z', score_state: 'UNSCORABLE', score: null }, DOC_RECOVERY] } }) },
    { match: /rest\/v1\/health_readings\?.*select=metric/, reply: () => ({ status: 200, body: [] }) },
    { match: /rest\/v1\/health_readings$/, reply: (url, init) => ({ status: 201, body: JSON.parse(String(init?.body)), url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'sync' }, {}));
    assert.equal(out.code, 200);
    // 14,905,851 + 6,630,370 + 5,879,573 ms of sleep stages = 7.6 h; recovery is a percentage already
    assert.deepEqual((out.body as { readings: string[] }).readings, ['Sleep 7.6 h', 'HRV 32 ms', 'Resting heart rate 64 bpm', 'Readiness 44%']);
    const rows = JSON.parse(String(log.find((l) => /rest\/v1\/health_readings$/.test(l.url))!.init?.body));
    assert.equal(rows[0].recorded_at, DOC_SLEEP.start);
    assert.equal(rows[1].recorded_at, DOC_RECOVERY.created_at);
    assert.match(log.find((l) => /activity\/sleep/.test(l.url))!.url, /limit=7$/);
  } finally { restore(); }
});

test('api/connect — an expired access token is refreshed, and the rotated pair is stored', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?/, reply: () => ({ status: 200, body: [{ access_token: 'whoop-at-old', refresh_token: 'rt-1', expires_at: new Date(Date.now() - 60_000).toISOString(), scope: 'read:profile offline', connected_at: '2026-12-21T10:00:00.000Z' }] }) },
    { match: /api\.prod\.whoop\.com\/oauth\/oauth2\/token/, reply: (_u, init) => ({ status: 200, body: { access_token: 'whoop-at-new', expires_in: 3600, refresh_token: 'rt-2', scope: 'offline read:profile', token_type: 'bearer' } }) },
    { match: /developer\/v2\/activity\/sleep/, reply: (url, init) => {
        assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer whoop-at-new', 'the readings are read with the renewed token');
        return { status: 200, body: { records: [] } };
      } },
    { match: /developer\/v2\/recovery/, reply: () => ({ status: 200, body: { records: [] } }) },
    { match: /rest\/v1\/wearable_connections$/, reply: (url, init) => ({ status: 201, body: JSON.parse(String(init?.body)), url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'sync' }, {}));
    assert.equal(out.code, 200, JSON.stringify(out.body));
    const refresh = log.find((l) => /oauth2\/token/.test(l.url))!;
    const sent = form(refresh.init);
    assert.equal(sent.get('grant_type'), 'refresh_token');
    assert.equal(sent.get('refresh_token'), 'rt-1');
    assert.equal(sent.get('scope'), 'offline', 'the refresh asks for the scope WHOOP documents');
    const stored = log.filter((l) => /rest\/v1\/wearable_connections$/.test(l.url)).map((l) => JSON.parse(String(l.init?.body)))[0];
    assert.equal(stored.access_token, 'whoop-at-new', 'the new access token is saved');
    assert.equal(stored.refresh_token, 'rt-2', 'WHOOP invalidates the old refresh token, so the new one must be saved');
    assert.equal(stored.connected_at, '2026-12-21T10:00:00.000Z', 'a refresh does not reset the connection date');
  } finally { restore(); }
});

test('api/connect — a link that cannot be renewed, or that WHOOP rejects, says so instead of a generic failure', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const stored = { access_token: 'whoop-at-old', refresh_token: null, expires_at: new Date(Date.now() - 3600_000).toISOString(), scope: 'read:profile', connected_at: '2026-12-21T10:00:00.000Z' };
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?/, reply: () => ({ status: 200, body: [stored] }) },
    { match: /developer\/v2/, reply: () => ({ status: 401, body: { error: 'invalid_token' } }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'sync' }, {}));
    assert.equal(out.code, 409);
    assert.equal((out.body as { error: string }).error, 'LINK_EXPIRED');
    assert.match((out.body as { message: string }).message, /Disconnect and connect it again/);
    assert.ok(!log.some((l) => /developer\/v2|oauth2/.test(l.url)), 'nothing is asked of WHOOP without a usable token');
    // a token that looks valid but WHOOP refuses
    stored.refresh_token = 'rt-1'; stored.expires_at = new Date(Date.now() + 3600_000).toISOString();
    const out2 = await call(POST({ provider: 'whoop', action: 'sync' }, {}));
    assert.equal(out2.code, 409);
    assert.equal((out2.body as { error: string }).error, 'LINK_EXPIRED');
  } finally { restore(); }
});

test('api/connect — disconnect revokes the token at the provider and removes the link', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  let linked = true;
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?/, reply: (_u, init) => ({ status: init?.method === 'DELETE' ? 200 : 200, body: init?.method === 'DELETE' ? [{ id: 'row-1' }] : linked ? [{ access_token: 'whoop-at', refresh_token: 'rt', expires_at: null, scope: 'x', connected_at: '2026-12-21T10:00:00.000Z' }] : [] }) },
    { match: /developer\/v2\/user\/access/, reply: (_u, init) => {
        assert.equal(init?.method, 'DELETE');
        assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer whoop-at');
        linked = false;
        return { status: 200, body: {} };
      } },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const out = await call(POST({ provider: 'whoop', action: 'disconnect' }, {}));
    assert.equal(out.code, 200);
    assert.deepEqual(out.body, { ok: true, provider: 'whoop', connected: false, revoked: true });
    const del = log.find((l) => /wearable_connections/.test(l.url) && l.init?.method === 'DELETE')!;
    assert.match(del.url, /user_id=eq\.11111111-1111-4111-8111-111111111111&provider=eq\.whoop$/);
    assert.equal((del.init?.headers as Record<string, string>).Authorization, 'Bearer member-token');
    // asking twice is harmless
    assert.deepEqual((await call(POST({ provider: 'whoop', action: 'disconnect' }, {}))).body, { ok: true, provider: 'whoop', connected: false, revoked: true });
  } finally { restore(); }
});

test('api/connect — mapping helpers against WHOOP’s documented values', () => {
  const mapped = mapWhoop(
    { start: '2026-12-20T23:30:00.000Z', score: { stage_summary: { total_in_bed_time_milli: 25_200_000, total_awake_time_milli: 1_800_000 } } },
    { score: { recovery_score: 0.5, resting_heart_rate: 50, hrv_rmssd_milli: 45.4 } },
  );
  assert.equal(mapped.recorded_at, '2026-12-20T23:30:00.000Z');
  assert.deepEqual(mapped.readings.map((r) => [r.metric, r.value]), [['sleep_hours', 6.5], ['hrv_ms', 45], ['resting_hr', 50], ['readiness', 50]]);
  assert.deepEqual(mapWhoop(undefined, undefined).readings, [], 'nothing scored → nothing to import');
  // the recovery score is a percentage from 0 to 100 in WHOOP's v2 payload; a fraction (older payload) is converted
  assert.equal(recoveryPercent(44), 44);
  assert.equal(recoveryPercent(100), 100);
  assert.equal(recoveryPercent(1), 1);
  assert.equal(recoveryPercent(0), 0);
  assert.equal(recoveryPercent(0.72), 72);
  assert.equal(recoveryPercent('55'), 55);
  assert.equal(recoveryPercent(null), null);
  assert.equal(recoveryPercent('calibrating'), null);
  assert.equal(mapWhoop(null, { created_at: '2026-12-21T12:00:00.000Z', score: null }).readings.length, 0, 'an unscored record has no readings');
  assert.equal(newestScored([{ score_state: 'PENDING_SCORE', score: null }, { score: {} }])?.score_state, undefined, 'a record without a state but with a score counts as scored');
  assert.equal(newestScored(undefined), null);
  assert.deepEqual(mapCalendarEvent({ summary: 'Track sprint session', start: { dateTime: '2026-12-21T07:00:00-05:00' } }), { title: 'Track sprint session', starts_at: '2026-12-21T07:00:00-05:00', location: null, kind: 'training' });
  assert.equal(mapCalendarEvent({ summary: 'All-day trip', start: { date: '2026-12-25' } }), null, 'all-day events are skipped');
});
