import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/auth';
import { fetchRecentEvents, fetchFeedback, fetchMyOrders, fetchRecentErrors, fetchUxSignals, authFetch, InsightEvent, ErrorRow, UxSignalRow } from '../lib/dataService';
import { Boxes, Crosshair } from 'lucide-react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import {
  BarChart3,
  Users,
  ShoppingBag,
  MessageSquarePlus,
  RefreshCw,
  Activity,
  Star,
  MousePointerClick,
  Database,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { cn } from '../lib/utils';

/**
 * Insights — the tester-analytics dashboard. All data is first-party: events
 * recorded by our own consent-gated tracker plus orders and feedback, read
 * live from Supabase. Replaces the previous hardcoded "OperatorDashboard".
 */

type FeedbackRow = {
  id: string;
  name: string;
  email: string | null;
  rating: number | null;
  message: string;
  page: string | null;
  created_at: string;
};

const EVENT_COLORS: Record<string, string> = {
  page_view: '#0a0a0a',
  search: '#3d3d3d',
  add_to_cart: '#616161',
  checkout_step: '#8a8a8a',
  order_placed: '#e2452a',
  visit_started: '#b4b4b4',
  feedback_submitted: '#c9371d',
  ux_rage_click: '#e2452a',
  ux_dead_click: '#c9371d',
  ux_attention: '#3d3d3d',
};

export function InsightsDashboard() {
  const { user } = useAuth();
  const [events, setEvents] = useState<InsightEvent[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [errors, setErrors] = useState<ErrorRow[]>([]);
  const [uxSignals, setUxSignals] = useState<UxSignalRow[]>([]);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [explainState, setExplainState] = useState<Record<string, { loading: boolean; text?: string; error?: boolean }>>({});
  const [syncState, setSyncState] = useState<string | null>(null);
  const [heatPage, setHeatPage] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [ev, fb, errs, ux] = await Promise.all([fetchRecentEvents(), fetchFeedback(), fetchRecentErrors(), fetchUxSignals()]);
    setEvents(ev);
    setFeedback(fb as FeedbackRow[]);
    setErrors(errs);
    setUxSignals(ux);
    if (user) {
      const orders = await fetchMyOrders(user.id);
      setOrderCount(orders.length);
    }
    setRefreshedAt(new Date());
    setLoading(false);
  };

  const explainError = async (row: ErrorRow) => {
    setExplainState((prev) => ({ ...prev, [row.id]: { loading: true } }));
    try {
      const res = await authFetch('/api/explain-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: row.message, stack: row.stack, component: row.component, url: row.url }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setExplainState((prev) => ({ ...prev, [row.id]: { loading: false, text: data.explanation ?? 'No explanation returned.' } }));
    } catch {
      setExplainState((prev) => ({ ...prev, [row.id]: { loading: false, error: true } }));
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const sessions = new Set(events.map((e) => e.session_id));
    const byDay = new Map<string, number>();
    const byName = new Map<string, number>();
    for (const e of events) {
      const day = format(new Date(e.created_at), 'MMM d');
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
      byName.set(e.event_name, (byName.get(e.event_name) ?? 0) + 1);
    }
    const ratingsWithValues = feedback.filter((f) => typeof f.rating === 'number');
    const avgRating = ratingsWithValues.length
      ? (ratingsWithValues.reduce((a, f) => a + (f.rating ?? 0), 0) / ratingsWithValues.length).toFixed(1)
      : null;
    return {
      totalEvents: events.length,
      sessions: sessions.size,
      byDay: Array.from(byDay.entries()).map(([day, count]) => ({ day, count })).reverse(),
      topEvents: Array.from(byName.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8),
      sessionsList: Array.from(sessions).slice(0, 12).map((sid) => {
        const sessionEvents = events.filter((e) => e.session_id === sid);
        const last = sessionEvents[0];
        return {
          sessionId: sid,
          count: sessionEvents.length,
          signedIn: sessionEvents.some((e) => e.user_id),
          lastActivity: last ? formatDistanceToNowStrict(new Date(last.created_at)) + ' ago' : '—',
          lastEvent: last?.event_name ?? '—',
          pages: Array.from(new Set(sessionEvents.map((e) => e.page).filter(Boolean))).slice(0, 4),
        };
      }),
      avgRating,
    };
  }, [events, feedback]);

  const dbConnected = events.length > 0 || feedback.length > 0 || orderCount !== null;

  // UX signals: rage/dead clicks, form errors, scroll depth, attention grids per page.
  const ux = useMemo(() => {
    const byPage = new Map<string, { rage: number; dead: number; formErrors: number; depthSum: number; depthN: number; grid: number[]; samples: number; sessions: Set<string> }>();
    const ensure = (p: string) => {
      let v = byPage.get(p);
      if (!v) {
        v = { rage: 0, dead: 0, formErrors: 0, depthSum: 0, depthN: 0, grid: new Array(64).fill(0), samples: 0, sessions: new Set<string>() };
        byPage.set(p, v);
      }
      return v;
    };
    for (const row of uxSignals) {
      const p = row.page || '—';
      const v = ensure(p);
      v.sessions.add(row.session_id);
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      if (row.event_name === 'ux_rage_click') v.rage += 1;
      else if (row.event_name === 'ux_dead_click') v.dead += 1;
      else if (row.event_name === 'ux_form_error') v.formErrors += 1;
      else if (row.event_name === 'ux_scroll_depth') {
        const d = Number(meta.depth);
        if (Number.isFinite(d)) { v.depthSum += d; v.depthN += 1; }
      } else if (row.event_name === 'ux_attention' && Array.isArray(meta.grid)) {
        (meta.grid as unknown[]).forEach((cell, i) => {
          if (i < 64) v.grid[i] += Number(cell) || 0;
        });
        v.samples += Number(meta.samples) || 0;
      }
    }
    const pages = Array.from(byPage.entries())
      .map(([page, v]) => ({
        page,
        rage: v.rage,
        dead: v.dead,
        formErrors: v.formErrors,
        avgDepth: v.depthN ? Math.round((v.depthSum / v.depthN) * 100) : null,
        grid: v.grid,
        samples: v.samples,
        sessions: v.sessions.size,
      }))
      .sort((a, b) => b.rage + b.dead - (a.rage + a.dead) || b.samples - a.samples);
    return {
      friction: pages.filter((p) => p.rage > 0 || p.dead > 0 || p.formErrors > 0),
      heatPages: pages.filter((p) => p.samples >= 10),
      totals: pages.reduce((acc, p) => ({ rage: acc.rage + p.rage, dead: acc.dead + p.dead, formErrors: acc.formErrors + p.formErrors }), { rage: 0, dead: 0, formErrors: 0 }),
    };
  }, [uxSignals]);

  const heat = ux.heatPages.find((p) => p.page === heatPage) ?? ux.heatPages[0] ?? null;

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading insights">
        <div className="bg-white p-6 rounded-3xl border border-[#e3e3e3] h-24 animate-pulse" />
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="bg-white h-20 rounded-2xl border border-[#e3e3e3] animate-pulse" />
          <div className="bg-white h-20 rounded-2xl border border-[#e3e3e3] animate-pulse" />
          <div className="bg-white h-20 rounded-2xl border border-[#e3e3e3] animate-pulse" />
        </div>
        <div className="bg-white h-64 rounded-2xl border border-[#e3e3e3] animate-pulse" />
        <span className="sr-only">Loading insights data…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-[#e3e3e3] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-orange-500/10 rounded-xl border border-orange-500/25">
            <BarChart3 className="w-6 h-6 text-stone-400" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0a0a0a]">Insights — Tester Analytics</h1>
            <p className="text-xs text-stone-400 mt-1 max-w-2xl leading-relaxed">
              Live first-party data: how testers move through the platform, what they click, what they buy, and what
              they tell us. Recorded only from sessions where analytics consent is on.
            </p>
          </div>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <button
            onClick={load}
            disabled={loading}
            className="btn-subtle px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} aria-hidden="true" /> Refresh
          </button>
          {refreshedAt && (
            <span className="text-[10px] text-stone-400 font-mono">Updated {format(refreshedAt, 'HH:mm:ss')}</span>
          )}
        </div>
      </div>

      {!dbConnected && !loading && (
        <p className="text-xs text-amber-700 p-4 rounded-xl border border-amber-500/25 bg-amber-500/10 flex items-center gap-2">
          <Database className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          No analytics data is reachable. Either the database isn't connected in this build, or no tester sessions with
          analytics consent have been recorded yet.
        </p>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { icon: Activity, label: 'Events (last 500)', value: String(stats.totalEvents) },
          { icon: Users, label: 'Sessions seen', value: String(stats.sessions) },
          { icon: ShoppingBag, label: 'Your orders', value: orderCount === null ? '—' : String(orderCount) },
          { icon: MessageSquarePlus, label: 'Feedback items', value: String(feedback.length) },
          { icon: Star, label: 'Avg rating', value: stats.avgRating ?? '—' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white p-4 rounded-2xl border border-[#e3e3e3] shadow-sm">
            <span className="text-[10px] uppercase font-bold text-stone-400 flex items-center gap-1.5">
              <kpi.icon className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" /> {kpi.label}
            </span>
            <span className="text-2xl font-bold text-[#0a0a0a] mt-1 block">{kpi.value}</span>
          </div>
        ))}
      </div>

      {/* Events per day */}
      <section aria-labelledby="events-chart-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm">
        <h2 id="events-chart-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2 mb-3">
          <Activity className="w-4 h-4 text-stone-400" aria-hidden="true" /> Events per day
        </h2>
        {stats.byDay.length === 0 ? (
          <p className="text-xs text-stone-400 p-4 bg-white rounded-xl border border-[#e3e3e3]">
            No events yet. Once testers enable "Product Analytics" in Privacy &amp; Consent and use the app, activity appears here.
          </p>
        ) : (
          <div className="h-56" role="img" aria-label={`Bar chart of events per day, ${stats.totalEvents} events total`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byDay} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e3e3e3" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#a8a29e' }} />
                <YAxis tick={{ fontSize: 11, fill: '#a8a29e' }} allowDecimals={false} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 0, border: '1px solid #e3e3e3' }} />
                <Bar dataKey="count" fill="#0a0a0a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top events */}
        <section aria-labelledby="top-events-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm">
          <h2 id="top-events-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2 mb-3">
            <MousePointerClick className="w-4 h-4 text-stone-400" aria-hidden="true" /> Top events
          </h2>
          {stats.topEvents.length === 0 ? (
            <p className="text-xs text-stone-400">No events recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {stats.topEvents.map(([name, count]) => (
                <li key={name} className="flex items-center gap-3 text-xs">
                  <span className="w-40 font-semibold text-[#0a0a0a] capitalize truncate">{name.replace(/_/g, ' ')}</span>
                  <div className="flex-1 h-2 bg-white rounded-full overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((count / stats.topEvents[0][1]) * 100)}%`,
                        background: EVENT_COLORS[name] ?? '#0a0a0a',
                      }}
                    />
                  </div>
                  <span className="font-mono font-bold text-[#0a0a0a] w-10 text-right">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Sessions */}
        <section aria-labelledby="sessions-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm">
          <h2 id="sessions-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-stone-400" aria-hidden="true" /> Recent sessions
          </h2>
          {stats.sessionsList.length === 0 ? (
            <p className="text-xs text-stone-400">No sessions recorded yet.</p>
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {stats.sessionsList.map((s) => (
                <li key={s.sessionId} className="p-3 bg-white rounded-xl border border-[#e3e3e3] text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-stone-400 truncate">{s.sessionId}</span>
                    <span className={cn(
                      'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase',
                      s.signedIn ? 'bg-emerald-500/10 text-emerald-700' : 'bg-white text-stone-400'
                    )}>
                      {s.signedIn ? 'Signed in' : 'Anonymous'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-stone-400">
                    <span className="font-bold text-[#0a0a0a]">{s.count} events</span>
                    <span>•</span>
                    <span>last: {s.lastActivity}</span>
                  </div>
                  {s.pages.length > 0 && (
                    <div className="text-[10px] text-stone-400 mt-0.5 truncate">visited: {s.pages.join(' → ')}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* UX friction & attention */}
      <section aria-labelledby="ux-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-4">
        <h2 id="ux-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-stone-400" aria-hidden="true" /> UX friction &amp; attention
        </h2>
        <p className="text-[11px] text-stone-400 leading-relaxed">
          Where testers get stuck and where their attention sits, computed in-house from cursor dwell, clicks and
          scroll — recorded only for sessions with Product Analytics on, in coarse grid cells, never raw cursor
          paths. The attention grid is a cursor/scroll proxy, not eye tracking.
        </p>

        {uxSignals.length === 0 ? (
          <p className="text-xs text-stone-400 p-4 bg-white rounded-xl border border-[#e3e3e3]">
            No UX signals yet. They appear once testers with Product Analytics on move, click and scroll.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Rage clicks', value: ux.totals.rage },
                { label: 'Dead clicks', value: ux.totals.dead },
                { label: 'Form errors', value: ux.totals.formErrors },
              ].map((kpi) => (
                <div key={kpi.label} className="p-3 border border-[#e3e3e3] rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-stone-400 block">{kpi.label}</span>
                  <span className="text-xl font-bold text-[#0a0a0a] block mt-0.5 font-mono">{kpi.value}</span>
                </div>
              ))}
            </div>

            {ux.friction.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <caption className="sr-only">Friction signals by page</caption>
                  <thead>
                    <tr className="text-left text-[10px] uppercase font-bold text-stone-400 border-b border-[#e3e3e3]">
                      <th scope="col" className="py-2 pr-3 font-bold">Page</th>
                      <th scope="col" className="py-2 pr-3 font-bold">Rage</th>
                      <th scope="col" className="py-2 pr-3 font-bold">Dead</th>
                      <th scope="col" className="py-2 pr-3 font-bold">Form errors</th>
                      <th scope="col" className="py-2 pr-3 font-bold">Avg scroll</th>
                      <th scope="col" className="py-2 font-bold">Sessions</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {ux.friction.map((p) => (
                      <tr key={p.page} className="border-b border-[#f4f4f4]">
                        <td className="py-1.5 pr-3 font-semibold text-[#0a0a0a]">{p.page}</td>
                        <td className={cn('py-1.5 pr-3', p.rage > 0 ? 'text-[#e2452a] font-bold' : 'text-stone-400')}>{p.rage}</td>
                        <td className={cn('py-1.5 pr-3', p.dead > 0 ? 'text-[#c9371d] font-bold' : 'text-stone-400')}>{p.dead}</td>
                        <td className={cn('py-1.5 pr-3', p.formErrors > 0 ? 'text-amber-700 font-bold' : 'text-stone-400')}>{p.formErrors}</td>
                        <td className="py-1.5 pr-3 text-stone-400">{p.avgDepth === null ? '—' : `${p.avgDepth}%`}</td>
                        <td className="py-1.5 text-stone-400">{p.sessions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {ux.heatPages.length > 0 && heat && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Attention heatmap page">
                  {ux.heatPages.map((p) => (
                    <button
                      key={p.page}
                      role="tab"
                      aria-selected={heat.page === p.page}
                      onClick={() => setHeatPage(p.page)}
                      className={cn(
                        'px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500',
                        heat.page === p.page ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]' : 'bg-white text-stone-400 border-[#e3e3e3] hover:text-[#0a0a0a]'
                      )}
                    >
                      {p.page}
                    </button>
                  ))}
                </div>
                <div
                  className="grid grid-cols-8 gap-px bg-[#e3e3e3] border border-[#e3e3e3] max-w-md"
                  role="img"
                  aria-label={`Attention heatmap for ${heat.page}: ${heat.samples} dwell samples; hottest cell holds ${Math.round((Math.max(...heat.grid) / Math.max(1, heat.grid.reduce((a, b) => a + b, 0))) * 100)}% of attention`}
                >
                  {heat.grid.map((v, i) => {
                    const total = Math.max(1, heat.grid.reduce((a, b) => a + b, 0));
                    const share = v / total;
                    const alpha = v === 0 ? 0 : 0.08 + Math.min(1, share * 2.2) * 0.82;
                    return (
                      <div
                        key={i}
                        className="aspect-square bg-white"
                        style={v > 0 ? { backgroundColor: `rgba(225, 69, 42, ${alpha.toFixed(3)})` } : undefined}
                        title={`${heat.page} — cell ${Math.floor(i / 8) + 1},${(i % 8) + 1}: ${Math.round(share * 100)}% of ${heat.samples} samples`}
                      />
                    );
                  })}
                </div>
                <p className="text-[10px] text-stone-400 font-mono">
                  {heat.page}: {heat.samples} dwell samples • redder = more cursor attention
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {/* Health: error monitoring */}
      <section aria-labelledby="health-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-3">
        <h2 id="health-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <ShieldAlert className={cn('w-4 h-4', errors.length > 0 ? 'text-red-600' : 'text-orange-400')} aria-hidden="true" />
          Platform Health — Errors
          <span className={cn('badge-neutral', errors.length > 0 && 'badge-flag')}>{errors.length} recent</span>
        </h2>
        {errors.length === 0 ? (
          <p className="text-xs text-stone-400 p-4 bg-white rounded-xl border border-[#e3e3e3]">
            No errors captured. Client crashes, unhandled rejections, and render failures land here automatically with
            stack traces and the affected session.
          </p>
        ) : (
          <ul className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {errors.map((err) => {
              const state = explainState[err.id];
              return (
                <li key={err.id} className="p-3.5 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={cn(
                      'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border',
                      err.kind === 'boundary' ? 'bg-red-500/10 text-red-600 border-red-500/25'
                        : err.kind === 'server' ? 'bg-amber-500/10 text-amber-700 border-amber-500/25'
                        : 'bg-white text-stone-400 border-[#e3e3e3]'
                    )}>
                      {err.kind}
                    </span>
                    <span className="text-[10px] text-stone-400 font-mono">
                      {format(new Date(err.created_at), 'MMM d HH:mm:ss')} • {formatDistanceToNowStrict(new Date(err.created_at))} ago • {err.session_id.slice(0, 12)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#0a0a0a] break-words">{err.message}</p>
                  {err.stack && (
                    <details className="text-[10px] text-stone-400">
                      <summary className="cursor-pointer font-bold hover:text-[#0a0a0a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded">Stack trace</summary>
                      <pre className="mt-1 whitespace-pre-wrap break-words max-h-40 overflow-y-auto bg-white border border-[#e3e3e3] rounded-lg p-2">{err.stack}</pre>
                    </details>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => explainError(err)}
                      disabled={state?.loading}
                      className="btn-stone px-2.5 py-1 text-[10px] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      <Sparkles className="w-3 h-3 text-amber-700" aria-hidden="true" />
                      {state?.loading ? 'Analyzing…' : 'Explain & suggest fix (AI)'}
                    </button>
                  </div>
                  {state?.text && (
                    <div className="p-3 bg-orange-500/10 border border-orange-500/25 rounded-xl text-[11px] text-[#0a0a0a] leading-relaxed flex items-start gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-stone-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="whitespace-pre-wrap">{state.text}</span>
                    </div>
                  )}
                  {state?.error && (
                    <p role="alert" className="text-[10px] text-red-600 font-bold">
                      AI explanation unavailable (service not configured or upstream error).
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Supplier fulfillment (Supliful) */}
      <section aria-labelledby="supplier-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 id="supplier-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
            <Boxes className="w-4 h-4 text-stone-400" aria-hidden="true" /> Supplier Fulfillment (Supliful)
          </h2>
          <button
            onClick={async () => {
              setSyncState('loading');
              try {
                const res = await authFetch('/api/supliful?action=catalog');
                const data = await res.json();
                setSyncState(res.ok ? `Synced — ${data.totalInTable ?? data.synced ?? 0} supplier products on file` : `Sync failed (${data.error ?? res.status})`);
              } catch { setSyncState('Sync failed — network error'); }
            }}
            disabled={syncState === 'loading'}
            className="btn-stone px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', syncState === 'loading' && 'animate-spin')} aria-hidden="true" /> Sync supplier catalog
          </button>
        </div>
        <p className="text-[11px] text-stone-400 leading-relaxed">
          Pulls the Supliful white-label catalog (US fulfillment) into the platform. Marked products can be offered on
          the marketplace; paid orders containing them are forwarded automatically for packing and shipping.
        </p>
        {syncState?.startsWith('Synced') && (
          <p role="status" className="text-[11px] font-bold text-emerald-700 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">{syncState}</p>
        )}
        {syncState?.startsWith('Sync failed') && (
          <p role="alert" className="text-[11px] font-bold text-red-600 p-2.5 rounded-lg bg-red-500/10 border border-red-500/25">{syncState}</p>
        )}
      </section>

      {/* Feedback queue */}
      <section aria-labelledby="feedback-heading" className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-sm">
        <h2 id="feedback-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2 mb-3">
          <MessageSquarePlus className="w-4 h-4 text-red-600" aria-hidden="true" /> Tester feedback queue
        </h2>
        {feedback.length === 0 ? (
          <p className="text-xs text-stone-400">No feedback submitted yet. The red "Comments / Reviews" button (bottom-left) feeds this queue.</p>
        ) : (
          <ul className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {feedback.map((f) => (
              <li key={f.id} className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-[#0a0a0a]">{f.name}</span>
                  <span className="text-[10px] text-stone-400">
                    {format(new Date(f.created_at), 'MMM d, HH:mm')} • {formatDistanceToNowStrict(new Date(f.created_at))} ago{f.page ? ` • on ${f.page}` : ''}
                  </span>
                </div>
                {typeof f.rating === 'number' && (
                  <span className="inline-flex items-center gap-0.5" aria-label={`Rated ${f.rating} of 5`}>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <Star key={v} className={cn('w-3.5 h-3.5', v <= f.rating! ? 'fill-[#0a0a0a] text-[#0a0a0a]' : 'text-[#616161]')} aria-hidden="true" />
                    ))}
                  </span>
                )}
                <p className="text-xs text-stone-400 leading-relaxed">{f.message}</p>
                {f.email && <p className="text-[10px] text-stone-400 font-mono">reply-to: {f.email}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
