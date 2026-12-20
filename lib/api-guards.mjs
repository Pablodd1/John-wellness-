// Small shared guards for the public (unauthenticated) API routes: the voice
// endpoints and the fictional-demo chat. They hold server-side keys, so they
// accept same-origin browser traffic only and are rate limited per client.

/** True when the request comes from this site itself (or from a non-browser client with no Origin header). */
export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Best-effort fixed-window counter per key, in memory (one Vercel instance = one window). */
const buckets = new Map();

export function allow(key, limit, windowMs) {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size > 5000) buckets.clear();
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

export function clientKey(req) {
  const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
  return String(ip).split(',')[0].trim();
}

export function forbid(res, error, message) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(403).json({ error, message });
}
