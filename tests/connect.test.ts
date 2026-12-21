import { test } from 'node:test';
import assert from 'node:assert/strict';
import connect, { mapCalendarEvent, mapWhoop } from '../api/connect.js';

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
const SIGNED = { method: 'GET', headers: { authorization: `Bearer member-token`, host: 'john-wellness.vercel.app' } as Record<string, string>, query: {} as Record<string, unknown> };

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

test('api/connect — the gate answers 401 without a member token, and 405 for other methods', async () => {
  assert.equal((await call({ method: 'GET', headers: { host: 'x' }, query: { provider: 'whoop', action: 'status' } })).code, 401);
  assert.equal((await call({ method: 'DELETE', headers: SIGNED.headers, query: { provider: 'whoop', action: 'status' } })).code, 405);
});

test('api/connect — status reports honestly: not configured, not connected (with WHOOP settings absent)', async () => {
  const restore = stubHttp([{ match: /db\.example.*wearable_connections/, reply: () => ({ status: 200, body: [] }) }]);
  try {
    const out = await call({ ...SIGNED, query: { provider: 'whoop', action: 'status' } });
    assert.equal(out.code, 200);
    assert.deepEqual(out.body, { provider: 'whoop', name: 'WHOOP', configured: false, connected: false, connected_at: null });
    const unknown = await call({ ...SIGNED, query: { provider: 'strava', action: 'status' } });
    assert.equal(unknown.code, 400, 'an unknown provider is refused, not guessed');
  } finally { restore(); }
});

test('api/connect — connect returns the exact WHOOP authorize URL when configured, 501 when not', async () => {
  const restore = stubHttp([]);
  try {
    const off = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect', redirectUri: 'https://john-wellness.vercel.app/connections/callback.html' } });
    assert.equal(off.code, 501);
    assert.equal((off.body as { error: string }).error, 'NOT_CONFIGURED');
    process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
    const on = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect', redirectUri: 'https://john-wellness.vercel.app/connections/callback.html' } });
    assert.equal(on.code, 200);
    const url = new URL((on.body as { authorizeUrl: string }).authorizeUrl);
    assert.equal(url.origin + url.pathname, 'https://api.prod.whoop.com/oauth/oauth2/auth');
    assert.equal(url.searchParams.get('client_id'), 'wh-id');
    assert.equal(url.searchParams.get('redirect_uri'), 'https://john-wellness.vercel.app/connections/callback.html');
    assert.match(url.searchParams.get('scope') as string, /read:recovery/);
    const evil = await call({ ...SIGNED, query: { provider: 'whoop', action: 'connect', redirectUri: 'https://evil.example/connections/callback.html' } });
    assert.equal(evil.code, 400, 'a redirect to another site is refused');
  } finally { restore(); }
});

test('api/connect — exchange stores the tokens on the member’s own row', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /api\.prod\.whoop\.com\/oauth\/oauth2\/token/, reply: (_u, init) => {
        const form = new URLSearchParams(String(init?.body));
        return { status: 200, body: { access_token: 'whoop-at', refresh_token: 'whoop-rt', expires_in: 3600, token_type: 'bearer' } };
      } },
    { match: /db\.example.*rest\/v1\/wearable_connections/, reply: (url) => ({ status: 201, body: [{ id: 'row-1' }], url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const req = { ...SIGNED, method: 'POST', body: JSON.stringify({ code: 'auth-code-1', redirectUri: 'https://john-wellness.vercel.app/connections/callback.html' }), headers: { ...SIGNED.headers, 'content-type': 'application/json', origin: 'https://john-wellness.vercel.app' }, socket: { remoteAddress: '203.0.113.9' }, query: { provider: 'whoop', action: 'exchange' } };
    const out = await call(req);
    assert.equal(out.code, 200);
    assert.deepEqual(out.body, { ok: true, provider: 'whoop', connected: true });
    const tokenCall = log.find((l) => /oauth2\/token/.test(l.url))!;
    const form = new URLSearchParams(String(tokenCall.init?.body));
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(form.get('client_secret'), 'wh-secret');
    const store = log.find((l) => /rest\/v1\/wearable_connections/.test(l.url))!;
    const sent = JSON.parse(String(store.init?.body));
    assert.equal(sent.user_id, USER.id, 'the row belongs to the member');
    assert.equal(sent.access_token, 'whoop-at');
    const auth = (store.init?.headers as Record<string, string>).Authorization;
    assert.equal(auth, 'Bearer member-token', 'rows are written with the member’s own token, under row-level security');
  } finally { restore(); }
});

test('api/connect — a WHOOP sync maps the latest recovery and sleep and skips duplicates', async () => {
  const log: { url: string; init?: RequestInit }[] = [];
  const restore = stubHttp([
    { match: /rest\/v1\/wearable_connections\?.*select=access_token/, reply: () => ({ status: 200, body: [{ access_token: 'whoop-at', refresh_token: 'rt', expires_at: new Date(Date.now() + 3600_000).toISOString(), scope: 'x' }] }) },
    { match: /developer\/v2\/activity\/sleep/, reply: () => ({ status: 200, body: { records: [{ start: '2026-12-20T23:30:00.000Z', score: { stage_summary: { total_in_bed_time_milli: 28_000_000, total_awake_time_milli: 3_000_000 }, sleep_performance_percentage: 92 } }] } }) },
    { match: /developer\/v2\/recovery/, reply: () => ({ status: 200, body: { records: [{ score: { recovery_score: 0.72, resting_heart_rate: 51, hrv_rmssd_milli: 61 } }] } }) },
    { match: /rest\/v1\/health_readings\?.*select=metric/, reply: () => ({ status: 200, body: [{ metric: 'hrv_ms' }] }) },
    { match: /rest\/v1\/health_readings$/, reply: (url, init) => ({ status: 201, body: JSON.parse(String(init?.body)), url }) },
  ], log);
  process.env.WHOOP_CLIENT_ID = 'wh-id'; process.env.WHOOP_CLIENT_SECRET = 'wh-secret';
  try {
    const req = { ...SIGNED, method: 'POST', body: '{}', headers: { ...SIGNED.headers, 'content-type': 'application/json', origin: 'https://john-wellness.vercel.app' }, socket: { remoteAddress: '203.0.113.9' }, query: { provider: 'whoop', action: 'sync' } };
    const out = await call(req);
    assert.equal(out.code, 200);
    const body = out.body as { imported: number; readings: string[] };
    assert.equal(body.imported, 3, 'sleep, resting heart rate and readiness; the HRV row already existed');
    assert.ok(body.readings.some((r) => r.startsWith('sleep_hours 6.9')), body.readings.join(' · '));
    assert.ok(body.readings.some((r) => r.startsWith('resting_hr 51')), body.readings.join(' · '));
    const insert = log.find((l) => /rest\/v1\/health_readings$/.test(l.url))!;
    const rows = JSON.parse(String(insert.init?.body)) as { metric: string; source: string; user_id: string }[];
    assert.ok(rows.every((r) => r.source === 'WHOOP' && r.user_id === USER.id));
  } finally { restore(); }
});

test('api/connect — mapping helpers', () => {
  const mapped = mapWhoop(
    { start: '2026-12-20T23:30:00.000Z', score: { stage_summary: { total_in_bed_time_milli: 25_200_000, total_awake_time_milli: 1_800_000 } } },
    { score: { recovery_score: 0.5, resting_heart_rate: 50, hrv_rmssd_milli: 45.4 } },
  );
  assert.equal(mapped.recorded_at, '2026-12-20T23:30:00.000Z');
  assert.deepEqual(mapped.readings.map((r) => [r.metric, r.value]), [['sleep_hours', 6.5], ['hrv_ms', 45], ['resting_hr', 50], ['readiness', 50]]);
  assert.deepEqual(mapWhoop(undefined, undefined).readings, [], 'nothing scored → nothing to import');
  assert.deepEqual(mapCalendarEvent({ summary: 'Track sprint session', start: { dateTime: '2026-12-21T07:00:00-05:00' } }), { title: 'Track sprint session', starts_at: '2026-12-21T07:00:00-05:00', location: null, kind: 'training' });
  assert.equal(mapCalendarEvent({ summary: 'All-day trip', start: { date: '2026-12-25' } }), null, 'all-day events are skipped');
});
