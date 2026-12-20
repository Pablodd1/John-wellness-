// Retire shared sessions. The guest button opens an isolated browser demo.
export default function handler(_req, res) {
  res.status(410).json({ error: 'SHARED_LOGIN_RETIRED', demo: '/?demo=1' });
}
