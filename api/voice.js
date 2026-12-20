/**
 * Vercel Serverless Function: /api/voice/* (via vercel.json rewrite)
 *
 * Cloud voice backend for VoiceLayer on CuasarX Longevity By Keel. The keys
 * stay on the server, so every route is same-origin only and rate limited:
 *   - GET  /api/voice/health   -> liveness and the active providers (no secrets)
 *   - GET  /api/voice/config   -> widget enablement, TTS flags and the voice ids
 *   - GET  /api/voice/weather  -> live Open-Meteo weather for a city (no invented fallback)
 *   - POST /api/voice/speak    -> cloud TTS (xAI "ara" voice or Deepgram Aura-2) with a 0.7–1.5 speed
 *   - POST /api/voice/ask      -> OFF unless VOICE_ASK_ENABLED=true; the host answers AI questions
 *                                 itself through its own consent-gated routes
 *   - POST /api/voice/beacon   -> acknowledged, nothing is stored
 */
import { allow, clientKey, forbid, isSameOrigin } from '../lib/api-guards.mjs';

const VERSION = '0.8.0';
const SPEED_MIN = 0.7;
const SPEED_MAX = 1.5;
const RATE = { windowMs: 60 * 1000, speak: 40, ask: 15, other: 240 };

const WMO_MAP = {
  0: { en: 'clear and sunny', es: 'despejado y soleado', raining: false, dry: true },
  1: { en: 'mostly sunny', es: 'mayormente soleado', raining: false, dry: true },
  2: { en: 'partly cloudy', es: 'parcialmente nublado', raining: false, dry: true },
  3: { en: 'overcast', es: 'nublado', raining: false, dry: true },
  45: { en: 'foggy', es: 'con niebla', raining: false, dry: false },
  48: { en: 'foggy', es: 'con niebla', raining: false, dry: false },
  51: { en: 'light drizzle', es: 'llovizna ligera', raining: true, dry: false },
  53: { en: 'drizzle', es: 'llovizna', raining: true, dry: false },
  55: { en: 'heavy drizzle', es: 'llovizna fuerte', raining: true, dry: false },
  61: { en: 'light rain', es: 'lluvia ligera', raining: true, dry: false },
  63: { en: 'raining', es: 'lloviendo', raining: true, dry: false },
  65: { en: 'heavy rain', es: 'lluvia fuerte', raining: true, dry: false },
  80: { en: 'rain showers', es: 'chubascos', raining: true, dry: false },
  81: { en: 'rain showers', es: 'chubascos', raining: true, dry: false },
  82: { en: 'heavy rain showers', es: 'chubascos fuertes', raining: true, dry: false },
  95: { en: 'thunderstorm', es: 'tormenta eléctrica', raining: true, dry: false },
};

function parseBody(req) {
  try {
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return {};
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'OPTIONS') {           // no CORS headers are ever sent: other sites cannot call these routes
    res.status(204).end();
    return;
  }
  const route = String(req.query?.route || req.url || '')
    .replace(/^\/api\/voice\/?/, '')
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '');

  const xaiKey = (process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim();
  const dgKey = (process.env.DEEPGRAM_API_KEY || '').trim();
  const hasXai = xaiKey.length > 10;
  const hasDg = dgKey.length > 10;
  // Speech-to-text is the browser's own. The engine would ask POST /api/voice/token for a short-lived key to use
  // Deepgram's recogniser, and this project has no such route: a Deepgram key here only adds a text-to-speech fallback.
  const dgStt = false;
  const askEnabled = process.env.VOICE_ASK_ENABLED === 'true';

  if (route === 'health' || route === 'config' || route === '') {
    // public read-only facts; the same-origin rule would block nothing here but keeps the policy uniform
    if (route === 'health') {
      res.status(200).json({
        ok: true, version: VERSION, cloud: true,
        tts: hasXai ? 'grok-voice' : hasDg ? 'deepgram-aura-2' : null,
        stt: dgStt ? 'deepgram' : 'browser',
        speed: { min: SPEED_MIN, max: SPEED_MAX },
        ask: askEnabled,
      });
      return;
    }
    res.status(200).json({
      enabled: process.env.VOICELAYER_ENABLED !== 'false',
      grok: hasXai,
      deepgram: hasXai || hasDg,
      deepgramStt: dgStt,
      aiAsk: askEnabled,
      aiProvider: askEnabled ? 'grok' : 'none',
      speed: { min: SPEED_MIN, max: SPEED_MAX, default: 1.2 },
      voices: hasXai ? { en: 'ara', es: 'ara' } : { en: 'aura-2-athena-en', es: 'aura-2-selena-es' },
    });
    return;
  }

  if (!isSameOrigin(req)) { forbid(res, 'FORBIDDEN_ORIGIN', 'This route answers the Keel site only.'); return; }
  const client = clientKey(req);
  const limit = route === 'speak' ? RATE.speak : route === 'ask' ? RATE.ask : RATE.other;
  if (!allow(`voice:${route}:${client}`, limit, RATE.windowMs)) {
    res.status(429).json({ error: 'RATE_LIMITED' });
    return;
  }

  if ((route === 'speak' || route === 'ask') && req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  if (route === 'weather') {
    const lat = parseFloat(String(req.query?.lat || '25.7617')) || 25.7617;
    const lon = parseFloat(String(req.query?.lon || '-80.1918')) || -80.1918;
    const city = String(req.query?.city || 'Miami').slice(0, 60);
    try {
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,weather_code&temperature_unit=fahrenheit&timezone=auto`;
      const r = await fetch(omUrl, { signal: AbortSignal.timeout(4000) });
      if (r.ok) {
        const d = await r.json();
        const cur = d.current || {};
        const tempF = Math.round(Number(cur.temperature_2m));
        const code = Number(cur.weather_code ?? 0);
        const wmo = WMO_MAP[code] || { en: 'partly cloudy', es: 'parcialmente nublado', raining: Number(cur.rain || 0) > 0, dry: Number(cur.rain || 0) === 0 };
        const raining = wmo.raining || Number(cur.rain || 0) > 0 || Number(cur.precipitation || 0) > 0;
        res.status(200).json({ ok: true, city, tempF, tempC: Math.round(((tempF - 32) * 5) / 9), raining, dry: !raining, condition: { en: wmo.en, es: wmo.es }, code, source: 'open-meteo', fetchedAt: new Date().toISOString() });
        return;
      }
    } catch { /* fall through: no invented weather */ }
    res.status(503).json({ ok: false, error: 'weather_unavailable' });
    return;
  }

  if (route === 'speak' && req.method === 'POST') {
    const body = parseBody(req);
    const text = String(body.text || '').trim().slice(0, 700);
    const lang = body.lang === 'es' ? 'es' : 'en';
    const speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number(body.speed) || 1));
    if (!text) {
      res.status(400).json({ error: 'empty' });
      return;
    }
    if (hasXai) {
      try {
        const gr = await fetch('https://api.x.ai/v1/tts', {
          method: 'POST',
          headers: { Authorization: `Bearer ${xaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice_id: 'ara', language: lang, speed, text_normalization: true }),
          signal: AbortSignal.timeout(12000),
        });
        if (gr.ok) {
          const buf = Buffer.from(await gr.arrayBuffer());
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('X-Voice-Provider', 'grok-voice');
          res.setHeader('X-Voice-Speed', String(speed));
          res.status(200).send(buf);
          return;
        }
      } catch { /* fall through to the next provider */ }
    }
    if (hasDg) {
      const voice = lang === 'es' ? 'aura-2-selena-es' : 'aura-2-athena-en';
      try {
        const dr = await fetch(`https://api.deepgram.com/v1/speak?model=${voice}&encoding=mp3`, {
          method: 'POST',
          headers: { Authorization: `Token ${dgKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(12000),
        });
        if (dr.ok) {
          const buf = Buffer.from(await dr.arrayBuffer());
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('X-Voice-Provider', 'deepgram-aura-2');
          res.setHeader('X-Voice-Speed', '1');
          res.status(200).send(buf);
          return;
        }
      } catch { /* fall through */ }
    }
    res.status(503).json({ error: 'tts_not_configured' });
    return;
  }

  if (route === 'ask' && req.method === 'POST') {
    // The host answers AI questions through its own consent-gated routes (the signed-in /api/coach or the
    // bounded /api/keel-demo). This unconsented shortcut stays off unless the owner opts in.
    res.status(askEnabled ? 501 : 403).json({ error: askEnabled ? 'ai_ask_retired' : 'AI_ASK_DISABLED' });
    return;
  }

  if (route === 'beacon' || route === 'demand') {
    res.status(202).json({ ok: true, stored: false });
    return;
  }

  res.status(404).json({ error: 'not_found', route });
}
