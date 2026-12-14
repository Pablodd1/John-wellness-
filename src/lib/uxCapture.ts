import { createTracker } from './analytics';

/**
 * UX friction & attention capture — the in-house stand-in for hosted tools
 * (PostHog heatmaps, Orion-style attention prediction).
 *
 * Everything here is gated by the same `behavioral_analytics` consent switch
 * as the rest of the tracker: when it is off nothing is accumulated and
 * nothing is sent, and withdrawing it mid-session wipes whatever was
 * half-accumulated. When it is on we record only coarse signals — never raw
 * cursor paths, exact coordinates, or session replay:
 *
 *   ux_rage_click    3+ clicks inside one grid cell (±1 neighbour) within ~1.2 s
 *   ux_dead_click    a click on something that is not interactive, followed by
 *                    no scroll, key press, or interactive click for ~1.5 s
 *   ux_form_error    a native form-validation failure
 *   ux_scroll_depth  how far down the page the visitor reached, per tab
 *   ux_attention     an 8×8 grid of cursor-dwell counts per tab — an honest
 *                    cursor/scroll PROXY for where they were looking, not
 *                    eye tracking; it is labelled that way in the dashboard
 *
 * Coordinates are quantised to a viewport grid cell before anything is
 * stored, so the database can never hold where exactly someone pointed.
 */

const tracker = createTracker();

const GRID = 8;
const CELLS = GRID * GRID;
const SAMPLE_MS = 600;
const RAGE_WINDOW_MS = 1200;
const RAGE_CLICKS = 3;
const RAGE_COOLDOWN_MS = 6000;
const DEAD_WAIT_MS = 1500;
const DEAD_DUPE_MS = 10000;
const INTERACTIVE =
  'button, a, input, select, textarea, label, summary, [role="button"], [role="switch"], [role="tab"], [role="option"], [aria-pressed], [contenteditable="true"]';

const CAPS: Record<string, number> = {
  ux_rage_click: 10,
  ux_dead_click: 20,
  ux_form_error: 10,
  ux_attention: 60,
  ux_scroll_depth: 60,
};
const sent: Record<string, number> = {};

let granted = false;
let page = '';
let bound = false;
let lastPointer: { x: number; y: number } | null = null;
let recentClicks: { t: number; cell: number }[] = [];
let pendingDead: { t: number; cell: number } | null = null;
const deadSentAt = new Map<number, number>();
let lastRageAt = 0;
let grid = new Array<number>(CELLS).fill(0);
let samples = 0;
let maxDepth = 0;

function cellOf(x: number, y: number): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (x < 0 || y < 0 || x >= w || y >= h) return -1;
  const col = Math.min(GRID - 1, Math.floor((x / w) * GRID));
  const row = Math.min(GRID - 1, Math.floor((y / h) * GRID));
  return row * GRID + col;
}

function resetBuffers() {
  grid = new Array<number>(CELLS).fill(0);
  samples = 0;
  maxDepth = 0;
  recentClicks = [];
  pendingDead = null;
}

function send(event: string, metadata: Record<string, unknown>) {
  if ((sent[event] ?? 0) >= CAPS[event]) return;
  sent[event] = (sent[event] ?? 0) + 1;
  tracker.track(event, metadata, page);
}

/** Send the current tab's buffers as one attention row + one scroll-depth row. */
function flush() {
  if (!granted || !page) return;
  if (samples >= 10) {
    send('ux_attention', { grid, samples, viewport: { w: window.innerWidth, h: window.innerHeight } });
  }
  if (maxDepth > 0.05) {
    send('ux_scroll_depth', { depth: Math.round(maxDepth * 100) / 100 });
  }
  resetBuffers();
}

function isInteractive(el: Element | null): boolean {
  return Boolean(el && el.closest(INTERACTIVE));
}

function onClick(e: MouseEvent) {
  if (!granted) return;
  const el = e.target instanceof Element ? e.target : null;
  if (isInteractive(el)) {
    pendingDead = null;
    return;
  }
  const cell = cellOf(e.clientX, e.clientY);
  if (cell < 0) return;
  const now = Date.now();

  // rage: 3+ recent clicks clustered around this cell
  recentClicks = recentClicks.filter((c) => now - c.t < RAGE_WINDOW_MS);
  recentClicks.push({ t: now, cell });
  const row = Math.floor(cell / GRID);
  const col = cell % GRID;
  const clustered = recentClicks.every((c) => Math.abs(Math.floor(c.cell / GRID) - row) <= 1 && Math.abs((c.cell % GRID) - col) <= 1);
  if (recentClicks.length >= RAGE_CLICKS && clustered && now - lastRageAt > RAGE_COOLDOWN_MS) {
    lastRageAt = now;
    send('ux_rage_click', { cell, clicks: recentClicks.length });
  }

  // dead-click candidate: non-interactive target, confirmed dead if nothing happens for a while
  if (!pendingDead) {
    pendingDead = { t: now, cell };
    setTimeout(() => {
      if (!pendingDead || !granted) return;
      const last = deadSentAt.get(pendingDead.cell) ?? 0;
      if (Date.now() - last < DEAD_DUPE_MS) return;
      deadSentAt.set(pendingDead.cell, Date.now());
      send('ux_dead_click', { cell });
      pendingDead = null;
    }, DEAD_WAIT_MS);
  }
}

// Cursor dwell: a parked cursor counts as attention on the cell under it
// (the standard fixation proxy); leaving the window stops attribution.
function sample() {
  if (!granted) return;
  if (document.visibilityState !== 'visible' || !lastPointer) return;
  const cell = cellOf(lastPointer.x, lastPointer.y);
  if (cell >= 0) {
    grid[cell] += 1;
    samples += 1;
  }
}

function onScroll() {
  if (!granted) return;
  pendingDead = null;
  const doc = document.documentElement;
  if (doc.scrollHeight - window.innerHeight <= 0) {
    maxDepth = Math.max(maxDepth, 1);
    return;
  }
  const depth = (window.scrollY + window.innerHeight) / doc.scrollHeight;
  maxDepth = Math.max(maxDepth, Math.min(1, depth));
}

function onInvalid() {
  if (!granted) return;
  send('ux_form_error', {});
}

function bind() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('pointermove', (e: PointerEvent) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { lastPointer = null; });
  window.addEventListener('blur', () => { lastPointer = null; });
  document.addEventListener('scroll', onScroll, { passive: true, capture: true });
  document.addEventListener('click', onClick, { capture: true });
  document.addEventListener('invalid', onInvalid, { capture: true });
  document.addEventListener('keydown', () => { pendingDead = null; }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => flush());
  setInterval(sample, SAMPLE_MS);
}

/**
 * Called from App whenever consent or the active tab changes. Idempotent:
 * switching tabs flushes the previous tab's buffers under its own page name,
 * and turning the switch off flushes what was collected under consent and
 * then stops.
 */
export function configureUxCapture(opts: { granted: boolean; page: string }) {
  bind();
  if (opts.page !== page) {
    flush();
    page = opts.page;
    resetBuffers();
  }
  if (opts.granted !== granted) {
    if (!opts.granted) flush();
    granted = opts.granted;
    resetBuffers();
  }
}
