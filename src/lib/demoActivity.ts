import type { ActivityRow } from './dataService';

const key = (id: string) => 'keel-interest-' + id;

export function activity(id: string): ActivityRow[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(key(id)) || '[]');
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

export function resetActivity(id: string) {
  const count = activity(id).length;
  try { sessionStorage.removeItem(key(id)); return count; }
  catch { return null; }
}

export function recordActivity(id: string, event: string, metadata: Record<string, unknown> = {}) {
  if (!['product_view', 'add_to_cart', 'order_placed'].includes(event)) return;
  const row = { event_name: event, created_at: new Date().toISOString(), metadata };
  try {
    sessionStorage.setItem(key(id), JSON.stringify([row, ...activity(id)].slice(0, 200)));
    window.dispatchEvent(new Event('keel-activity'));
  } catch { /* Private browsing can block storage. */ }
}
