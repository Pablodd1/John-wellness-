import { orderCatalog } from './lib/packGen';
import { format, addDays } from 'date-fns';
import { supabase } from './lib/supabase';
import { canPurchase, excludedProduct, isSamplePouch, coachContext, demoProfile, memberPersona, memberProfile, slotFor, today, scheduled } from './lib/plan';
import { KeelChat } from './components/KeelChat';
import { loadMemberOrders, useKeelBrain } from './lib/useKeelBrain';
import { toPriceLines } from './lib/cartPricing';
import { useCoachMemory } from './lib/coachMemory';
import { fetchSubscriptions, updateSubscription, type SubscriptionRow } from './lib/dataService';
import { useVoiceState, voice } from './lib/voiceBridge';
import { savePreference } from './lib/preferences';
import type { CalendarEvent, DemoOrder } from './types';
import type { KeelAction, MemberReadings } from './lib/keel';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { fmt } from './lib/money';
import { packMetaFor, priceCartItems } from './lib/cartPricing';
import { motion, AnimatePresence } from 'motion/react';
import { SYNTHETIC_USERS, MOCK_PRODUCTS, BIOHACKING_PROTOCOLS } from './data';
import { UserProfile, Product, TelemedicineMode } from './types';
import { calculateOrganSystems, generateExecutiveReport } from './utils/organModeling';
// Sections load their own bundle when first opened (charts, store, practice tools stay off the first screen).
const Marketplace = React.lazy(() => import('./components/Marketplace').then((m) => ({ default: m.Marketplace })));
const SupplementManager = React.lazy(() => import('./components/SupplementManager').then((m) => ({ default: m.SupplementManager })));
const BiomarkerTrends = React.lazy(() => import('./components/BiomarkerTrends').then((m) => ({ default: m.BiomarkerTrends })));
const CommunityConnect = React.lazy(() => import('./components/CommunityConnect').then((m) => ({ default: m.CommunityConnect })));
const AdminPatientMonitor = React.lazy(() => import('./components/AdminPatientMonitor').then((m) => ({ default: m.AdminPatientMonitor })));
const InsightsDashboard = React.lazy(() => import('./components/InsightsDashboard').then((m) => ({ default: m.InsightsDashboard })));
const CartPage = React.lazy(() => import('./components/CartPage').then((m) => ({ default: m.CartPage })));
const ConsentCenter = React.lazy(() => import('./components/ConsentCenter').then((m) => ({ default: m.ConsentCenter })));
const TelemedicineVisit = React.lazy(() => import('./components/TelemedicineVisit').then((m) => ({ default: m.TelemedicineVisit })));
const PerformanceResearch = React.lazy(() => import('./components/PerformanceResearch').then((m) => ({ default: m.PerformanceResearch })));

/** Shown while a section's bundle arrives. */
function SectionLoading() {
  return <p className="p-6 text-xs text-stone-500" role="status" aria-live="polite">Loading…</p>;
}
import { UserProfileTab } from './components/UserProfileTab';
import { FeedbackButton } from './components/FeedbackButton';
import { IntentBanner } from './components/IntentBanner';
import { CartDrawer, CartItem } from './components/CartDrawer';
import { KeelPacks } from './components/KeelPacks';
import { SubscriptionsPanel } from './components/SubscriptionsPanel';
import { CuasarLogo } from './components/CuasarLogo';
import { GlassNav, GlassNavItem } from './components/GlassNav';
import { FirstRunConsent } from './components/FirstRunConsent';
import { FirstVisitOnboarding } from './components/FirstVisitOnboarding';
import { AuthGate } from './components/AuthGate';
import { AuthProvider, useAuth } from './lib/auth';
import { ConsentProvider, useConsent } from './lib/consent';
import { authFetch, fetchMyReadings, fetchCatalog, fetchBriefing, composeBriefingText } from './lib/dataService';
import { createTracker, configureTracker, setPage as setTrackerPage } from './lib/analytics';
import { configureUxCapture } from './lib/uxCapture';
import { installGlobalErrorHandlers, configureErrorReporter } from './lib/errorMonitor';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CommandCenter } from './components/CommandCenter';
import { 
  ShoppingBag, 
  ShoppingCart, 
  Shield, 
  Pill, 
  Sparkles, 
  Users, 
  Menu, 
  X, 
  Activity, 
  MessageSquare, 
  TrendingUp, 
  User, 
  Stethoscope, 
  Search, 
  Mic, 
  ChevronDown, 
  Flame, 
  Zap, 
  Repeat, 
  Dna, 
  CheckCircle2, 
  AlertTriangle,
  Truck,
  PhoneCall,
  Video,
  FlaskConical,
  Database,
  ArrowRight,
  Compass,
  Dumbbell,
  Briefcase,
  ChartColumn,
  Tablets
} from 'lucide-react';
import { cn } from './lib/utils';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SessionView />
      </AuthProvider>
    </ErrorBoundary>
  );
}

function SessionView() {
  const { user, loading, dbReady } = useAuth();
  const [seed, select] = useState(SYNTHETIC_USERS[0]);
  if (loading) return <p role="status">Checking your session…</p>;
  if (dbReady && !user) return <AuthGate />;
  const scope = user?.id ?? 'demo';
  return (
    <ConsentProvider key={scope} scope={scope}>
      <AppInner key={user ? scope : seed.id} seed={seed} select={select} />
    </ConsentProvider>
  );
}

function AppInner({ seed, select }: { seed: UserProfile; select: (user: UserProfile) => void }) {
  const { user: authUser, profile: authProfile, signOut, saveProfile } = useAuth();
  // Practice tools and video visits belong to staff accounts (app_metadata.supplier_admin). For a member,
  // CuasarX is wellness support — no clinic surface is shown to them.
  const isStaff = (authUser?.app_metadata as Record<string, unknown> | undefined)?.supplier_admin === true;
  const { isGranted } = useConsent();
  const tracker = useRef(createTracker());
  const [coachNudge, setCoachNudge] = useState(false);
  const authEmail = authUser?.email ?? null;
  const [catalogSource, setCatalogSource] = useState<'database' | 'demo' | 'checking'>('checking');
  const [activeUser, setActiveUser] = useState<UserProfile>(() =>
    authUser ? memberProfile(authUser.id, authProfile?.user_id === authUser.id ? authProfile : null) : demoProfile(seed)
  );
  const [saveError, setSaveError] = useState('');
  const consentAI = isGranted('ai_processing');
  const sync = isGranted('wearable_sync');
  useEffect(() => {
    if (!authUser || authProfile?.user_id !== authUser.id) return;
    setActiveUser(prev => ({ ...prev, name: authProfile.name, lifestylePersona: memberPersona(authProfile), goals: authProfile.goals ?? [],
      baselineDiagnostics: authProfile.baseline_diagnostics ?? undefined }));
  }, [authProfile, authUser?.id]);

  useEffect(() => {
    if (!activeUser.demo) return;
    try {
      sessionStorage.setItem('keel-demo-v2-' + activeUser.id, JSON.stringify({
        ...activeUser, date: format(new Date(), 'yyyy-MM-dd'),
      }));
    } catch { setSaveError('Storage unavailable. Demo edits last until you leave this page.'); }
  }, [activeUser]);

  useEffect(() => {
    if (!authUser || !supabase) return;
    let stale = false;
    void Promise.all([
      supabase.from('calendar_events').select('id,title,starts_at,location,kind')
        .eq('user_id', authUser.id).order('starts_at'),
      supabase.from('user_regimens').select('id,product_id,custom_name,custom_price,dosage,timing').eq('user_id', authUser.id),
    ]).then(([calendar, regimen]) => {
      if (stale) return;
      if (calendar.error || regimen.error) setSaveError('Some account data could not be loaded.');
      const inventory: Product[] = [];
      for (const row of regimen.data ?? []) {
        // custom rows carry a pack built by Keel (sample packs); catalog rows map to the store product
        const product = row.product_id
          ? MOCK_PRODUCTS.find(p => p.id === row.product_id)
          : row.custom_name
            ? { id: `custom-${row.id ?? 'pack'}`, name: row.custom_name, description: 'Pack built from your profile', category: 'Nutrition' as const, status: 'owned' as const, riskLevel: 'low' as const, price: Number(row.custom_price ?? 0) }
            : null;
        if (!product || !canPurchase(product) || inventory.some(p => p.id === product.id)) continue;
        inventory.push({ ...product, status: 'owned', daysRemaining: 30, unitsInStock: 30,
          dailyDosage: row.dosage || undefined, timing: row.timing || undefined });
      }
      setActiveUser(prev => ({
        ...prev, calendar: calendar.data ?? [],
        inventory: [...prev.inventory.filter(p => p.id.startsWith('supp-custom-')), ...inventory],
      }));
    });
    return () => { stale = true; };
  }, [authUser?.id]);

  // First-visit onboarding: once per account, after registration
  useEffect(() => {
    if (!authUser) return;
    const key = 'cx_onboarded_' + authUser.id;
    try {
      if (!localStorage.getItem(key)) setShowOnboarding(true);
    } catch { /* storage unavailable */ }
  }, [authUser]);

  // Catalog connectivity check (products are seeded to match the bundled demo
  // data, so this drives the honest "connected" indicator rather than content).
  const [activeTab, setActiveTab] = useState<'marketplace' | 'supplements' | 'trends' | 'profile' | 'cart' | 'research' | 'community' | 'consent' | 'admin' | 'operator' | 'command'>('profile');
  const [marketplaceDepartment, setMarketplaceDepartment] = useState<string>('all');
  const [incomingEvaluation, setIncomingEvaluation] = useState<{ text: string; senderName: string } | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [videoVisit, setVideoVisit] = useState<{ mode: TelemedicineMode; patient: UserProfile } | null>(null);

  const openVideoVisit = (mode: TelemedicineMode, patient: UserProfile) => {
    setVideoVisit({ mode, patient });
  };
  
  // Drawers & Modals
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);

  // Search

  // Real device readings (health_readings) — override demo metrics for AI layers
  // deltaPct is null when there is no earlier week to compare: a 0 there would read as "no change"
  const [realMetrics, setRealMetrics] = useState<Record<string, { value: number; unit: string; deltaPct: number | null }> | null>(null);
  // The member's newest readings, so "how did I sleep last night?" is answered from their own device
  const [latestReadings, setLatestReadings] = useState<MemberReadings | null>(null);

  // Cart
  const [storedCart, setCartItems] = useState<CartItem[]>([]);
  const cartItems = useMemo(() => storedCart.filter(i => canPurchase(i.product, activeUser)), [storedCart, activeUser]);
  useEffect(() => {
    if (cartItems.length !== storedCart.length) setCartItems(cartItems);
  }, [cartItems, storedCart]);
  // The app's one price calculation for the cart, plus the pack metadata its lines need.
  const packs = useMemo(() => packMetaFor(activeUser), [activeUser]);
  const cartPrice = useMemo(() => priceCartItems(cartItems, packs), [cartItems, packs]);

  // ---- Keel: one brain for typed chat, Quick Assist and the voice widget ----------------------
  const { enabled: memoryOn } = useCoachMemory();
  const voiceState = useVoiceState();
  const [memberOrders, setMemberOrders] = useState<DemoOrder[] | undefined>(undefined);
  const [memberSubs, setMemberSubs] = useState<SubscriptionRow[]>([]);
  const loadMemberCommerce = useCallback(() => {
    if (!authUser) return;
    const id = authUser.id;
    void Promise.all([loadMemberOrders(id), fetchSubscriptions(id)])
      .then(([orders, subs]) => { setMemberOrders(orders); setMemberSubs(subs); })
      .catch(() => { /* order and auto-delivery answers then say the data is not on file */ });
  }, [authUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (authUser) loadMemberCommerce();
    else { setMemberOrders(undefined); setMemberSubs([]); }
  }, [authUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const prevTabRef = useRef<typeof activeTab | null>(null);
  const lastTabRef = useRef(activeTab);
  useEffect(() => {
    if (lastTabRef.current !== activeTab) { prevTabRef.current = lastTabRef.current; lastTabRef.current = activeTab; }
  }, [activeTab]);
  // A deep link (#admin, #operator) never opens a practice tool for a visitor or a member.
  useEffect(() => {
    if (!isStaff && (activeTab === 'admin' || activeTab === 'operator')) setActiveTab('profile');
  }, [isStaff, activeTab]);

  // Performs an action Keel confirmed with the visitor. Demo data stays in the component state; for a
  // signed-in member the calendar and auto-delivery changes are saved to their own account (scoped by user id).
  const brainNoteRef = useRef<(text: string) => void>(() => {});
  const runKeelAction = (action: KeelAction) => {
    const u = activeUser;
    switch (action.type) {
      case 'navigate':
        setActiveTab(action.tab);
        if (action.anchor) window.setTimeout(() => document.getElementById('keel-' + action.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
        return;
      case 'go-back':
        if (prevTabRef.current) setActiveTab(prevTabRef.current);
        return;
      case 'add-to-cart': {
        const known = orderCatalog(u);
        action.items.forEach((item) => {
          const product = known.find((p) => p.id === item.productId);
          if (!product || !canPurchase(product, u)) return;      // unknown or restricted items never enter the cart
          handleAddProductsToCart(Array.from({ length: item.quantity }, () => product), { isSubscription: item.subscription });
          if (item.subscription) handleToggleCartSubscription(product.id, true);   // an existing line keeps its old delivery setting otherwise
        });
        return;
      }
      case 'remove-from-cart':
        handleRemoveCartItem(action.productId);
        return;
      case 'clear-cart':
        handleClearCart();
        return;
      case 'log': {
        const done = new Set(u.completed ?? []);
        action.productIds.forEach((id) => { if (action.done) done.add(id); else done.delete(id); });
        handleUpdateUserData({ completed: [...done] });
        return;
      }
      case 'add-event': {
        const event = action.event;
        const show = (id: string) => handleUpdateUserData({ calendar: [...(activeUser.calendar ?? []), { ...event, id }] });
        if (!authUser || !supabase) { show(event.id); return; }
        void supabase.from('calendar_events')
          .insert({ user_id: authUser.id, title: event.title, starts_at: event.starts_at, location: event.location, kind: event.kind })
          .select('id').single()
          .then(({ data, error }) => { if (error || !data) brainNoteRef.current('The event could not be saved to your account. Please try again.'); else show(String(data.id)); });
        return;
      }
      case 'remove-event': {
        const drop = () => handleUpdateUserData({ calendar: (activeUser.calendar ?? []).filter((e) => e.id !== action.eventId) });
        if (!authUser || !supabase) { drop(); return; }
        void supabase.from('calendar_events').delete().eq('id', action.eventId).eq('user_id', authUser.id)
          .then(({ error }) => { if (error) brainNoteRef.current('The event could not be removed from your account. Please try again.'); else drop(); });
        return;
      }
      case 'set-goal':
        handleUpdateUserData({ goals: [action.goal] });
        return;
      case 'set-device':
        handleUpdateUserData({ device: action.device });
        return;
      case 'set-subscription': {
        if (!authUser) {
          handleUpdateUserData({ subscriptions: (u.subscriptions ?? []).map((row) => (row.id === action.subscriptionId ? { ...row, ...action.patch } : row)) });
          return;
        }
        void updateSubscription(authUser.id, action.subscriptionId, action.patch as Parameters<typeof updateSubscription>[2])
          .then((ok) => { if (!ok) brainNoteRef.current('The auto-delivery could not be updated. Please try again.'); else loadMemberCommerce(); });
        return;
      }
      case 'set-preference':
        if (!savePreference(u, action.value)) brainNoteRef.current('The preference could not be saved on this device.');
        return;
      case 'add-products':
        handleAddProductsToCart(action.products);
        setActiveTab('cart');
        return;
      case 'set-profile': {
        // Profile facts by voice or text: age → demographics; sport and weekly hours → sports profile.
        const bd = JSON.parse(JSON.stringify(u.baselineDiagnostics ?? {})) as NonNullable<UserProfile['baselineDiagnostics']>;
        if (action.sport !== undefined || action.weeklyHours !== undefined) {
          bd.sportsProfile = { primaryDiscipline: '', weeklyHours: 0, zone2WeeklyHours: 0, activeInjuries: [], ...bd.sportsProfile };
          if (action.sport !== undefined) bd.sportsProfile.primaryDiscipline = action.sport;
          if (action.weeklyHours !== undefined) bd.sportsProfile.weeklyHours = action.weeklyHours;
        }
        if (action.age !== undefined) bd.demographics = { ...bd.demographics, age: action.age };
        handleUpdateUserData({
          ...(action.age !== undefined ? { age: action.age } : {}),
          ...(Object.keys(bd).length ? { baselineDiagnostics: bd } : {}),
        });
        return;
      }
    }
  };
  const keelActionRef = useRef(runKeelAction);
  keelActionRef.current = runKeelAction;
  const brain = useKeelBrain({
    user: activeUser,
    cart: toPriceLines(cartItems, packs),
    orders: activeUser.demo ? activeUser.orders : memberOrders,
    subscriptions: activeUser.demo ? activeUser.subscriptions ?? [] : memberSubs,
    aiConsented: consentAI,
    memoryOn,
    deviceAverages: sync ? realMetrics : null,
    readings: sync ? latestReadings : null,
    onAction: (action) => keelActionRef.current(action),
  });
  brainNoteRef.current = brain.note;

  // A peer's insight from the group chat is weighed by the live coach, once per insight (not by the local rules).
  const evaluatedInsight = useRef<string | null>(null);
  useEffect(() => {
    if (!consentAI || !incomingEvaluation?.text) return;
    const key = incomingEvaluation.senderName + '|' + incomingEvaluation.text;
    if (evaluatedInsight.current === key) return;
    evaluatedInsight.current = key;
    setChatOpen(true);
    void brain.ask(
      'A member of my group, ' + incomingEvaluation.senderName + ', shared this insight: "' + incomingEvaluation.text + '". How well is it supported by human evidence, and does it fit my profile and current regimen?',
      'quick-assist',
      { forceModel: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingEvaluation]);

  // URL Hash Deep-linking
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#vitamins' || hash.includes('vitamin')) {
        setActiveTab('marketplace');
        setMarketplaceDepartment('vitamins');
        setTimeout(() => {
          const el = document.getElementById('vitamins');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
      } else if (hash === '#aosm' || hash.includes('organ') || hash.includes('longevity')) {
        setActiveTab('profile');
      } else if (hash === '#deals' || hash === '#marketplace') {
        setActiveTab('marketplace');
        setMarketplaceDepartment('all');
      } else if (hash === '#supplements' || hash === '#regimen') {
        setActiveTab('supplements');
      } else if (hash === '#cart') {
        setActiveTab('cart');
      } else if (hash === '#trends' || hash === '#biomarkers') {
        setActiveTab('trends');
      } else if (hash === '#profile' || hash === '#dna' || hash === '#labs') {
        setActiveTab('profile');
      } else if (hash === '#assist' || hash === '#command') {
        setActiveTab('command');
      } else if (hash === '#research' || hash === '#performance') {
        setActiveTab('research');
      } else if (hash === '#community') {
        setActiveTab('community');
      } else if (hash === '#privacy' || hash === '#consent') {
        setActiveTab('consent');
      } else if (hash === '#admin') {
        setActiveTab('admin');
      } else if (hash === '#operator') {
        setActiveTab('operator');
      }
    };

    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  // Catalog connectivity check (products are seeded to match the bundled demo
  // data, so this drives the honest "connected" indicator rather than content).
  useEffect(() => {
    let cancelled = false;
    fetchCatalog().then(({ source }) => {
      if (!cancelled) setCatalogSource(source);
    });
    return () => { cancelled = true; };
  }, []);

  // First-party analytics: only records when behavioral_analytics consent is on.
  useEffect(() => {
    configureTracker({ granted: isGranted('behavioral_analytics'), userId: authUser?.id ?? activeUser.id });
    return () => configureTracker({ granted: false, userId: null });
  }, [isGranted, authUser?.id, activeUser.id]);

  // Use only recent account readings when wearable sync is enabled.
  useEffect(() => {
    if (!authUser || !sync) { setRealMetrics(null); setLatestReadings(null); return; }
    let cancelled = false;
    fetchMyReadings().then((rows) => {
        if (cancelled || !rows.length) return;
        const map: Record<string, { value: number; unit: string; deltaPct: number | null }> = {};
        const byMetric = new Map<string, typeof rows>();
        rows.forEach((r) => {
          if (!byMetric.has(r.metric)) byMetric.set(r.metric, []);
          byMetric.get(r.metric)!.push(r);
        });
        const now = Date.now();
        for (const [metric, rs] of byMetric) {
          const recent = rs.filter(r => {
            const age = now - Date.parse(r.recorded_at);
            return age >= 0 && age <= 7 * 864e5 && Number.isFinite(r.value);
          });
          const prior = rs.filter((r) => {
            const t = new Date(r.recorded_at).getTime();
            return t > now - 37 * 864e5 && t <= now - 30 * 864e5;
          });
          if (!recent.length) continue;
          const avg = (list: typeof rows) => list.reduce((a, r) => a + r.value, 0) / list.length;
          const value = Math.round(avg(recent) * 10) / 10;
          const priorAvg = prior.length ? avg(prior) : 0;
          const deltaPct = priorAvg ? Math.round(((value - priorAvg) / priorAvg) * 1000) / 10 : null;
          map[metric] = { value, unit: recent[0].unit, deltaPct };
        }
        if (!cancelled) {
          setRealMetrics(map);
          // the newest reading of each kind from the last seven days (rows arrive newest first)
          const fresh = (r: typeof rows[number]) => { const age = now - Date.parse(r.recorded_at); return age >= 0 && age <= 7 * 864e5 && Number.isFinite(r.value); };
          const newest = {
            sleep_hours: byMetric.get('sleep_hours')?.find(fresh),
            hrv_ms: byMetric.get('hrv_ms')?.find(fresh),
            resting_hr: byMetric.get('resting_hr')?.find(fresh),
            readiness: byMetric.get('readiness')?.find(fresh),
          };
          const picked = Object.values(newest).filter(Boolean) as typeof rows;
          setLatestReadings(picked.length ? {
            source: picked[0].source,
            at: picked.map((r) => r.recorded_at).sort().pop()!,
            sleep_hours: newest.sleep_hours?.value, hrv_ms: newest.hrv_ms?.value, resting_hr: newest.resting_hr?.value, readiness: newest.readiness?.value,
          } : null);
        }
      }).catch(() => {});
    return () => { cancelled = true; };
  }, [authUser, sync]);

  // Error monitoring: global crash handlers + identity context. Errors are
  // operationally necessary telemetry (no health data) and are not consent-gated.
  useEffect(() => {
    const remove = installGlobalErrorHandlers();
    return remove;
  }, []);
  useEffect(() => {
    configureErrorReporter({ id: authUser?.id ?? null, email: authUser?.email ?? null });
  }, [authUser?.id, authUser?.email]);

  // Share the same bounded context with voice, quick assist and chat.
  useEffect(() => {
    const w = window as any;
    // Whether the voice widget exists at all follows AI-processing consent (lib/voiceBridge); this only feeds it context.
    if (!consentAI) return;
    const profileDetails = coachContext(activeUser).profileDetails;
    const applyToVoiceLayer = () => {
      try {
        const events = today(activeUser).map(e => ({
          title: e.title, time: format(new Date(e.starts_at), 'HH:mm'), kind: e.kind,
        }));
        const calEvents = events.filter(e => e.kind === 'appointment');
        const workCalEvents = events.filter(e => e.kind !== 'appointment');
        const medsToTake = activeUser.inventory.filter(p => scheduled(p) && !excludedProduct(activeUser, p)).map(p => ({
          name: p.name, time: p.timing, taken: !!activeUser.completed?.includes(p.id),
        }));
        const mergedToBuy = activeUser.inventory.filter(p => scheduled(p) && !excludedProduct(activeUser, p) && (p.daysRemaining ?? Infinity) <= 7)
          .map(p => ({ name: p.name, daysRemaining: p.daysRemaining, status: 'low' }));
        const sample = activeUser.demo && activeUser.device !== 'Off';
        const profilePayload = {
          name: activeUser.name, goals: activeUser.goals, ...profileDetails,
          ...(sample ? { readiness: activeUser.readiness, metrics: activeUser.metrics } : {}),
        };
        const inventoryPayload = activeUser.inventory;
        const knowledgePayload = [{ heading: 'Checkout', text: 'Test orders only. No payment or shipping.' }];
        const signalsPayload = {
          name: activeUser.name.split(' ')[0], calendar: calEvents, workCalendar: workCalEvents,
          toTake: medsToTake, toBuy: mergedToBuy, goals: activeUser.goals?.join(', ') ?? '',
          metrics: sample ? {
            sleep_hours: { value: activeUser.metrics.sleep.current, unit: 'h', source: 'Demo' },
            hrv: { value: activeUser.metrics.hrv.current, unit: 'ms', source: 'Demo' },
            resting_hr: { value: activeUser.metrics.rhr.current, unit: 'bpm', source: 'Demo' },
          } : (sync ? realMetrics ?? {} : {}),
        };

        const customActions = [
          {
            id: 'open_organ_longevity',
            name: 'open_organ_longevity',
            label: 'Open Organ Longevity (AOSM)',
            phrases: ['open organ longevity', 'show organ longevity', 'go to organ longevity', 'show biological age model'],
            handler: () => {
              setActiveTab('profile');
              return `Opened Organ Longevity (AOSM) for ${activeUser.name}.`;
            },
          },
          {
            id: 'open_lab_telemetry',
            name: 'open_lab_telemetry',
            label: 'Open Lab Telemetry & Biomarkers',
            phrases: ['open lab telemetry', 'show lab telemetry', 'show my bloodwork', 'open biomarkers'],
            handler: () => {
              setActiveTab('trends');
              return `Opened Lab Telemetry for ${activeUser.name}: ${profileDetails.biomarkers}.`;
            },
          },
          {
            id: 'open_biohacking',
            name: 'open_biohacking',
            label: 'Open Biohacking & Recovery Protocols',
            phrases: ['open biohacking', 'show biohacking protocols', 'open recovery protocols'],
            handler: () => {
              setActiveTab('profile');
              return `Opened Biohacking & Recovery Protocols for ${activeUser.name}.`;
            },
          },
          {
            id: 'open_regimen',
            name: 'open_regimen',
            label: 'Open Daily Supplement Regimen',
            phrases: ['open regimen', 'show my daily regimen', 'open my stack'],
            handler: () => {
              setActiveTab('supplements');
              return `Opened Daily Regimen for ${activeUser.name}.`;
            },
          },
          {
            id: 'open_marketplace',
            name: 'open_marketplace',
            label: 'Open Longevity Marketplace',
            phrases: ['open marketplace', 'go to marketplace', 'browse supplements'],
            handler: () => {
              setActiveTab('marketplace');
              return 'Opened the CuasarX Longevity Marketplace.';
            },
          },
          {
            id: 'open_ai_coach',
            name: 'open_ai_coach',
            label: 'Open the Keel chat',
            phrases: ['open chat panel', 'open keel chat', 'chat with keel'],
            handler: () => {
              setChatOpen(true);
              return 'Opened the Keel chat.';
            },
          },
          {
            id: 'switch_athlete_persona',
            name: 'switch_athlete_persona',
            label: 'Switch Active Athlete / Client Persona',
            phrases: ['switch athlete', 'switch user', 'switch persona', 'next athlete'],
            handler: () => {
              const idx = SYNTHETIC_USERS.findIndex((u) => u.id === activeUser.id);
              const next = SYNTHETIC_USERS[(idx + 1) % SYNTHETIC_USERS.length];
              if (!activeUser.demo) return 'Switching is only available in the demo.';
              select(next);
              return `Switched demo to ${next.name}.`;
            },
          },
        ];

        // Universal Symbiotic Manifest (discoverable by VoiceLayer & any AI agent / developer)
        const symbiosisSpec = {
          appName: 'CuasarX Longevity By Keel',
          repo: 'John-wellness-',
          userId: activeUser.id,
          profile: profilePayload,
          calendar: calEvents,
          workCalendar: workCalEvents,
          toTake: medsToTake,
          toBuy: mergedToBuy,

          inventory: inventoryPayload,
          knowledge: knowledgePayload,
          signals: signalsPayload,
          actions: customActions,
        };

        w.__VOICELAYER_SYMBIOSIS__ = symbiosisSpec;

        if (w.VoiceLayer?.symbiosis?.handshake) {
          w.VoiceLayer.symbiosis.handshake(symbiosisSpec);
        } else {
          if (w.VoiceLayer?.setUser) w.VoiceLayer.setUser(activeUser.id, profilePayload);
          else w.VoiceLayer?.setProfile?.(profilePayload);
          w.VoiceLayer?.setKnowledge?.(knowledgePayload);
          w.VoiceLayer?.setSignals?.(signalsPayload);
          w.VoiceLayer?.setWorkCalendar?.(workCalEvents);
          w.VoiceLayer?.setInventory?.(inventoryPayload);
        }
      } catch { /* VoiceLayer not loaded yet */ }
    };

    applyToVoiceLayer();
    const t = window.setTimeout(applyToVoiceLayer, 1500);
    return () => {
      window.clearTimeout(t);

      delete w.__VOICELAYER_SYMBIOSIS__;
      w.VoiceLayer?.setSignals?.({});
      w.VoiceLayer?.setCart?.({ items: [], count: 0, total: 0 });
    };
  }, [activeUser, consentAI, realMetrics, sync, select]);

  useEffect(() => () => {
    const vl = (window as any).VoiceLayer;
    vl?.stop?.();          // consent changed or page left: stop speaking and release the microphone
    vl?.setProfile?.({});
    vl?.setCalendar?.([]);
    vl?.setWorkCalendar?.([]);
    vl?.setToTake?.([]);
    vl?.setToBuy?.([]);
  }, [consentAI]);

  // Keep VoiceLayer cart state synchronized with React cartItems
  useEffect(() => {
    const w = window as unknown as { VoiceLayer?: { setCart?: (c: unknown) => void } };
    if (!consentAI) return;
    const syncCart = () => {
      try {
        w.VoiceLayer?.setCart?.({
          count: cartPrice.itemsCount,
          total: fmt(cartPrice.subtotal),
          items: cartPrice.lines.map((line) => ({
            id: line.id,
            name: line.name,
            qty: line.quantity,
            price: fmt(line.unitCents),
          })),
        });
      } catch { /* ignore */ }
    };
    syncCart();
    const t = window.setTimeout(syncCart, 1600);
    return () => window.clearTimeout(t);
  }, [cartItems, consentAI, activeUser]);

  // Voice intent analytics: 'voicelayer:command' events → behavioral log.
  useEffect(() => {
    const onCmd = (e: Event) => {
      const detail = (e as CustomEvent).detail ?? {};
      tracker.current.track('voice_intent', { intent: detail.intent, language: detail.language }, activeTab);
    };
    const onComp = (e: Event) => {
      const detail = (e as CustomEvent).detail ?? {};
      tracker.current.track('voice_companion', { type: detail.type }, activeTab);
    };
    window.addEventListener('voicelayer:command', onCmd);
    window.addEventListener('voicelayer:companion', onComp);
    return () => {
      window.removeEventListener('voicelayer:command', onCmd);
      window.removeEventListener('voicelayer:companion', onComp);
    };
  }, [activeTab]);

  // Page-view tracking on tab change.
  useEffect(() => {
    setTrackerPage(activeTab);
    tracker.current.track('page_view', { tab: activeTab }, activeTab);
    // UX friction & attention capture follows the same consent switch; re-armed per tab so
    // attention grids and scroll depth are recorded per page.
    configureUxCapture({ granted: isGranted('behavioral_analytics'), page: activeTab });
    return () => configureUxCapture({ granted: false, page: activeTab });
  }, [activeTab, isGranted]);

  // Daily briefing: when the voice receptionist wakes, refresh live briefing signals.
  // If VoiceLayer has the built-in Briefing engine (vl.briefing), Companion.begin()
  // speaks the full briefing natively without interruption.
  const speakBriefing = useRef(0);
  useEffect(() => {
    if (!consentAI || activeUser.demo) return;
    const onAwake = async (e: Event) => {
      const state = (e as CustomEvent).detail?.state;
      if (state && state !== 'awake') return;
      if (speakBriefing.current && Date.now() - speakBriefing.current < 120000) return;
      speakBriefing.current = Date.now();
      const vl = (window as unknown as { VoiceLayer?: { say?: (t: string) => void; briefing?: unknown } }).VoiceLayer;
      if (!vl?.say) return;
      let coords: { lat?: number; lon?: number } = {};
      try {
        const perm = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
        if (perm?.state === 'granted') {
          const pos = await new Promise<GeolocationPosition>((res, rej) => {
            navigator.geolocation.getCurrentPosition(res, rej, { timeout: 4000 });
          });
          coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        }
      } catch { /* fall back to Miami */ }
      const b = await fetchBriefing(coords.lat, coords.lon);
      if (!b || vl.briefing) return;
      const first = activeUser.name.split(' ')[0];
      const text = composeBriefingText(b, first);
      setTimeout(() => { try { vl.say?.(text); } catch { /* panel closed mid-say */ } }, 4500);
    };
    window.addEventListener('voicelayer:glass', onAwake);
    return () => window.removeEventListener('voicelayer:glass', onAwake);
  }, [activeUser.name, consentAI]);

  // Proactive coach nudge: exit intent toward the browser chrome, once per
  // session, only while the assistant is closed.
  useEffect(() => {
    if (!isGranted('behavioral_analytics') || !consentAI) return;
    const onExitIntent = (e: MouseEvent) => {
      if (e.clientY > 8 || chatOpen) return;
      if (sessionStorage.getItem('cx_coach_nudged')) return;
      sessionStorage.setItem('cx_coach_nudged', '1');
      setCoachNudge(true);
      window.setTimeout(() => setCoachNudge(false), 12000);
    };
    document.addEventListener('mouseout', onExitIntent);
    return () => document.removeEventListener('mouseout', onExitIntent);
  }, [chatOpen, isGranted, consentAI]);

  const navigateToVitamins = () => {
    window.location.hash = 'vitamins';
    setActiveTab('marketplace');
    setMarketplaceDepartment('vitamins');
    setTimeout(() => {
      const el = document.getElementById('vitamins');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const handleUpdateUserData = (updatedFields: Partial<UserProfile>) => {
    setActiveUser(prev => ({
      ...prev,
      ...updatedFields
    }));
    // Persist the clinical intake / goals to the signed-in user's profile row.
    if (authUser && (updatedFields.baselineDiagnostics || updatedFields.goals)) {
      void saveProfile({
        ...(updatedFields.baselineDiagnostics ? { baseline_diagnostics: updatedFields.baselineDiagnostics as unknown as Record<string, unknown> } : {}),
        ...(updatedFields.goals ? { goals: updatedFields.goals } : {}),
        ...(updatedFields.name ? { name: updatedFields.name } : {}),
      }).then(ok => setSaveError(ok ? "" : "Profile changes could not be saved. Please retry."));
    }
  };

  const handleEvaluateGroupMessage = (text: string, senderName: string) => {
    setIncomingEvaluation({ text, senderName });
    setChatOpen(true);
  };

  const handleAddProductsToCart = (products: Product[], opts?: { isSubscription?: boolean }) => {
    products = products.filter(p => canPurchase(p, activeUser));
    if (!products.length) return;
    tracker.current.track('add_to_cart', { products: products.map(p => p.id), subscription: opts?.isSubscription ?? false });
    setCartItems(prev => {
      const next = prev.map(item => ({ ...item }));
      products.forEach(p => {
        const existing = next.find(i => i.product.id === p.id);
        if (existing) {
          existing.quantity += 1;
        } else {
          next.push({
            product: p,
            quantity: 1,
            isSubscription: opts?.isSubscription ?? false,
            frequency: '30'
          });
        }
      });
      return next;
    });
  };

  const handleUpdateCartQuantity = (productId: string, quantity: number) => {
    setCartItems(prev => prev.map(item => item.product.id === productId ? { ...item, quantity } : item));
  };

  const handleToggleCartSubscription = (productId: string, isSub: boolean, freq: '30' | '45' | '60' | '90' = '30') => {
    setCartItems(prev => prev.map(item => item.product.id === productId ? { ...item, isSubscription: isSub, frequency: freq } : item));
  };

  const handleRemoveCartItem = (productId: string) => {
    setCartItems(prev => prev.filter(item => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
    if (authUser) loadMemberCommerce();      // the cart empties after a saved order
  };

  // A (simulated) purchase feeds the taking workflow: what was bought becomes the regimen —
  // packs with a timing enter the AM / Midday / PM grouping, with a 30-day countdown that the
  // reorder logic already watches. Members also get a user_regimens row so it survives reloads.
  // On the demo profiles only the profile-built packs flow (the seeded catalog regimen is the
  // fixture the rest of the demo reads); for members every purchased item joins the regimen.
  const handlePurchased = (items: { product: Product; quantity: number }[]) => {
    const gained = items
      .filter(({ product }) => !activeUser.demo || product.id.startsWith('sample-'))
      .map(({ product, quantity }) => ({
        ...product, status: 'owned' as const,
        timing: product.timing ?? 'AM',
        unitsInStock: 30 * quantity, daysRemaining: 30 * quantity, dailyUsageRate: 1,
      }));
    if (!gained.length) return;
    setActiveUser(prev => {
      // A purchased pouch replaces the fictional starter for that slot only.
      // Keep all member records and manually added items.
      const retained = prev.inventory.filter(p => !gained.some(g => g.id === p.id ||
        (prev.demo && seed.inventory.some(i => i.id === p.id) && g.id === 'sample-' + slotFor(p).toLowerCase())));
      return { ...prev, inventory: [...retained, ...gained] };
    });
    if (authUser && supabase) {
      // a new purchase replaces the same pack on the regimen instead of stacking duplicates — a sample
      // pouch by its time of day, whatever ingredients the earlier pouch was built from
      const names = [...new Set([
        ...gained.map(g => g.name),
        ...gained.filter(g => g.id.startsWith('sample-'))
          .flatMap(g => activeUser.inventory.filter(p => isSamplePouch(p) && slotFor(p) === g.timing).map(p => p.name)),
      ])];
      void supabase.from('user_regimens').delete().in('custom_name', names).eq('user_id', authUser.id)
        .then(() => supabase.from('user_regimens').insert(gained.map(g => ({
          user_id: authUser.id,
          product_id: MOCK_PRODUCTS.some(p => p.id === g.id) ? g.id : null,
          custom_name: g.name, custom_price: g.price,
          dosage: g.dailyDosage ?? '1 serving daily', timing: g.timing,
          frequency_days: 30, is_subscription: false,
        }))))
        .then(({ error }) => { if (error) setSaveError('The purchase could not be saved to your regimen. Please retry.'); });
    }
  };

  const totalCartCount = cartPrice.itemsCount;
  const totalCartAmount = cartPrice.subtotal / 100;

  // One list feeds the capsule menu (≥1280), the tab row (<1280) and the path bar
  const navItems: { key: string; label: string; active: boolean; go: () => void }[] = [
    { key: 'profile', label: 'Profile', active: activeTab === 'profile', go: () => setActiveTab('profile') },
    { key: 'supplements', label: 'My Regimen', active: activeTab === 'supplements', go: () => setActiveTab('supplements') },
    { key: 'cart', label: 'The Cart', active: activeTab === 'cart', go: () => setActiveTab('cart') },
    { key: 'research', label: 'Research Base', active: activeTab === 'research', go: () => setActiveTab('research') },
    { key: 'command', label: 'Quick Assist', active: activeTab === 'command', go: () => setActiveTab('command') },
    { key: 'community', label: 'Peer Network', active: activeTab === 'community', go: () => setActiveTab('community') },
    { key: 'consent', label: 'Privacy & Consent', active: activeTab === 'consent', go: () => setActiveTab('consent') },
    // Practice tools belong to staff accounts — they are part of neither the visitor demo nor a member's app.
    ...(isStaff ? [
      { key: 'admin', label: 'Practice Portal', active: activeTab === 'admin', go: () => setActiveTab('admin') },
      { key: 'operator', label: 'Insights', active: activeTab === 'operator', go: () => setActiveTab('operator') },
    ] : []),
    { key: 'marketplace', label: 'Marketplace', active: activeTab === 'marketplace' && marketplaceDepartment === 'all', go: () => { setActiveTab('marketplace'); setMarketplaceDepartment('all'); } },
    { key: 'vitamins', label: 'Micronutrients', active: activeTab === 'marketplace' && marketplaceDepartment === 'vitamins', go: navigateToVitamins },
  ];

  // The capsule menu (≥1280) takes the same list; Micronutrients nests under Marketplace once it is open
  const NAV_ICONS: Record<string, React.ElementType> = {
    profile: User,
    supplements: Pill,
    cart: ShoppingCart,
    research: FlaskConical,
    command: MessageSquare,
    community: Users,
    consent: Shield,
    admin: Stethoscope,
    operator: ChartColumn,
    marketplace: ShoppingBag,
    vitamins: Tablets,
  };
  const toGlassItem = (item: (typeof navItems)[number]): GlassNavItem => ({
    key: item.key,
    label: item.label,
    icon: NAV_ICONS[item.key] ?? Compass,
    active: item.active,
    go: item.go,
    nestedUnder: item.key === 'vitamins' ? 'marketplace' : undefined,
    children: item.key === 'marketplace'
      ? navItems.filter(n => n.key === 'vitamins').map(toGlassItem)
      : undefined,
  });
  const glassItems = navItems.map(toGlassItem);

  const quickActions: { label: string; icon: React.ElementType; run: () => void }[] = [
    // a video visit is a staff tool — a member is never offered one
    ...(isStaff ? [{ label: 'Video Visit', icon: Video, run: () => openVideoVisit('patient', activeUser) }] : []),
    { label: 'Talk to Keel', icon: Mic, run: () => { if (consentAI) voice.talk(); else setChatOpen(true); } },
    { label: 'Ask Keel', icon: MessageSquare, run: () => setChatOpen(true) },
    { label: 'Safety Guide', icon: AlertTriangle, run: () => setEmergencyModalOpen(true) },
  ];

  // honest data-source indicator (products are seeded to match the bundled demo data)
  const dataStatus = (className: string) => (
    <span role="status" className={cn('inline-flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] whitespace-nowrap', className)}>
      <span
        aria-hidden="true"
        className={cn('w-[7px] h-[7px] flex-shrink-0', catalogSource === 'database' ? 'bg-[#e2452a]' : catalogSource === 'demo' ? 'bg-[#8a5a00]' : 'bg-[#c9c9c9]')}
      />
      {catalogSource === 'database' ? 'Database connected' : catalogSource === 'demo' ? 'Demo data' : 'Checking…'}
    </span>
  );

  const personaMenu = (position: string) => (
    <div
      role="menu"
      aria-label="Switch profile"
      onKeyDown={(e) => { if (e.key === 'Escape') setPersonaMenuOpen(false); }}
      className={cn('bg-white border border-[#0a0a0a]', position)}
    >
      <p className="k px-4 pt-3 pb-2 border-b border-[#e3e3e3]">Active member · {activeUser.lifestylePersona}</p>
      <p className="k px-4 pt-3 pb-1">Switch profile</p>
      <div className="pb-1">
        {(activeUser.demo ? SYNTHETIC_USERS : [activeUser]).map(u => (
          <button
            key={u.id}
            role="menuitem"
            onClick={() => { select(u); setPersonaMenuOpen(false); }}
            className={cn(
              'w-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 text-left text-xs cursor-pointer transition-colors',
              activeUser.id === u.id ? 'bg-[#0a0a0a] text-white' : 'hover:bg-[#f4f4f4]'
            )}
          >
            <span className="truncate font-medium">{u.name}</span>
            <span className={cn('font-mono text-[10px] uppercase tracking-[0.06em]', activeUser.id === u.id ? 'text-[#ff8a6b]' : 'text-[#616161]')}>
              {activeUser.id === u.id ? 'Active' : u.lifestylePersona.split(' ')[0]}
            </span>
          </button>
        ))}
      </div>
      <div className="p-3 border-t border-[#e3e3e3]">
        <button
          onClick={() => { setActiveTab('profile'); setPersonaMenuOpen(false); }}
          className="w-full h-9 bg-[#0a0a0a] text-white hover:bg-[#e2452a] text-xs font-semibold cursor-pointer transition-colors"
        >
          Manage Biomarker Profile
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col min-h-screen text-[#0a0a0a] font-sans pb-16 md:pb-0 xl:pb-0 xl:pl-[100px]">

      {/* ======================================================== */}
      {/* 0a. GLASS CAPSULE MENU (≥1280) — rail at rest, springs open to pick a section */}
      {/* ======================================================== */}
      <GlassNav
        items={glassItems}
        user={activeUser}
        email={authEmail}
        cartCount={totalCartCount}
        cartTotal={totalCartAmount}
        onOpenCart={() => setCartOpen(true)}
        onAskAi={() => setChatOpen(true)}
        onSignOut={signOut}
        canSignOut={!!authUser}
        personaMenuOpen={personaMenuOpen}
        onTogglePersona={() => setPersonaMenuOpen(v => !v)}
        renderPersonaMenu={(position) => personaMenu(position)}
      />

      {/* Content column: clears the capsule rail (100px) laid out by GlassNav */}
      <div className="flex flex-col flex-1 min-w-0">

      {/* ======================================================== */}
      {/* 0b. TOP BAR (≥1280) — path · data status · quick actions  */}
      {/* ======================================================== */}
      <div className="hidden xl:flex items-center justify-between gap-6 px-7 h-[52px] bg-white border-b border-[#e3e3e3] sticky top-0 z-40">
        <p className="font-mono text-[12px] text-[#616161] truncate">
          cuasarx / {activeUser.name.toLowerCase().replace(/\s+/g, '-')} /{' '}
          <span className="text-[#0a0a0a] font-medium">{navItems.find(n => n.active)?.key ?? activeTab}</span>
        </p>
        <div className="flex items-center flex-shrink-0">
          {dataStatus('mr-4 text-[#616161]')}
          {quickActions.map(a => (
            <button
              key={a.label}
              onClick={a.run}
              className="h-[52px] px-4 border-l border-[#e3e3e3] font-mono text-[11px] uppercase tracking-[0.06em] text-[#0a0a0a] hover:bg-[#f4f4f4] hover:text-[#e2452a] cursor-pointer transition-colors"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 1. HEADER (<1280) — ribbon · brand row · tab row          */}
      {/* ======================================================== */}
      <header className="xl:hidden bg-white sticky top-0 z-50 border-b border-[#e3e3e3]">

        {/* Ribbon: shipping notice · data status · account · quick actions */}
        <div className="border-b border-[#e3e3e3] h-8 px-3 md:px-6 flex items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="hidden sm:flex items-center gap-1.5 min-w-0 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#616161] whitespace-nowrap">
              <Truck className="w-3.5 h-3.5 text-[#757575] flex-shrink-0" aria-hidden="true" /> <span className="truncate">Complimentary cold-chain courier on orders $99+</span>
            </span>
          </div>

          <div className="flex items-center flex-shrink-0">
            {dataStatus('hidden lg:inline-flex h-5 px-2 border border-[#e3e3e3] text-[#616161]')}
            {authUser ? (
              <>
                <span className="hidden sm:inline-flex items-baseline gap-1.5 px-3 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#616161]" title={authEmail ?? undefined}>
                  <span className="text-[#0a0a0a] font-medium">{activeUser.name}</span>
                  <span className="hidden min-[1180px]:inline">· {authEmail}</span>
                </span>
                <button
                  onClick={() => signOut()}
                  className="h-8 px-2 sm:px-3 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#0a0a0a] hover:text-[#e2452a] hover:bg-[#f4f4f4] cursor-pointer transition-colors"
                >
                  Sign out
                </button>
              </>
            ) : (
              <span className="hidden sm:inline-flex px-3 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#616161]">
                Active persona: <span className="text-[#0a0a0a] font-medium ml-1">{activeUser.name}</span>
              </span>
            )}
            {quickActions.map(a => {
              const Icon = a.icon;
              return (
                <button
                  key={a.label}
                  onClick={a.run}
                  aria-label={a.label}
                  title={a.label}
                  className="relative h-8 min-w-[44px] px-0 inline-flex items-center justify-center font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#0a0a0a] hover:text-[#e2452a] hover:bg-[#f4f4f4] cursor-pointer transition-colors before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Brand row */}
        <div className="max-w-[1540px] mx-auto px-3 md:px-6 h-14 flex items-center justify-between gap-2 md:gap-4">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden -ml-2 p-2 hover:bg-[#f4f4f4] cursor-pointer transition-colors"
            title="Open Menu"
            aria-label="Open Menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button onClick={() => setActiveTab('marketplace')} className="cursor-pointer hover:opacity-70 transition-opacity flex-shrink-0" title="CuasarX home">
            <CuasarLogo size="sm" showSubtitle={true} />
          </button>

          {/* Persona switcher */}
          <div className="relative flex-shrink-0">
            <button
              onClick={() => setPersonaMenuOpen(v => !v)}
              aria-expanded={personaMenuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 px-2 py-1.5 hover:bg-[#f4f4f4] cursor-pointer transition-colors text-left"
            >
              <span className="leading-tight">
                <span className="k block">Profile</span>
                <span className="text-xs font-semibold">{activeUser.name.split(' ')[0]}</span>
              </span>
              <ChevronDown className={cn("w-3 h-3 text-[#616161] transition-transform", personaMenuOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {personaMenuOpen && personaMenu('absolute right-0 top-full mt-1.5 w-60 z-50')}
          </div>

          {/* Regimens shortcut */}
          <button
            onClick={() => setActiveTab('supplements')}
            className="hidden md:block px-2 py-1.5 hover:bg-[#f4f4f4] cursor-pointer transition-colors text-left leading-tight flex-shrink-0"
          >
            <span className="k block">Daily</span>
            <span className="text-xs font-semibold">Regimens</span>
          </button>

          {/* Cart */}
          <button
            onClick={() => setCartOpen(true)}
            className="flex items-center gap-2 px-3 min-h-11 bg-[#0a0a0a] text-white hover:bg-[#e2452a] cursor-pointer transition-colors flex-shrink-0"
            title="View Cart"
            aria-label={`View cart: ${totalCartCount} items`}
          >
            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
            {totalCartCount > 0 && <span className="text-xs font-semibold">{totalCartCount}</span>}
            <span className="hidden sm:inline font-mono text-[11px] text-white/70">(${totalCartAmount.toFixed(0)})</span>
          </button>
        </div>

        {/* Tab row */}
        <div className="border-t border-[#e3e3e3] px-2 md:px-4 h-11 flex items-stretch justify-between gap-2 overflow-x-auto scrollbar-none">
          <nav aria-label="Sections" className="flex items-stretch flex-shrink-0">
            {navItems.map(item => (
              <button
                key={item.key}
                onClick={item.go}
                aria-current={item.active ? 'page' : undefined}
                className={cn(
                  "px-3 text-xs whitespace-nowrap transition-colors cursor-pointer",
                  item.active ? "bg-[#0a0a0a] text-white font-semibold" : "text-[#3d3d3d] font-medium hover:bg-[#f4f4f4] hover:text-[#0a0a0a]"
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Phones reach the assistant from the ribbon icons and the raised centre button; this cluster only fits from tablet width. */}
          <div className="hidden md:flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setEmergencyModalOpen(true)}
              className="h-8 px-2.5 border border-[#e2452a] text-[#c9371d] hover:bg-[#fdf3f0] text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              <span>Safety Guide</span>
            </button>

            <button
              onClick={() => setChatOpen(!chatOpen)}
              aria-label="Chat with Keel by typing"
              title="Chat with Keel by typing"
              className="relative h-8 px-2.5 border border-[#0a0a0a] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
            >
              <MessageSquare className="w-3 h-3" aria-hidden="true" />
              <span className="hidden lg:inline">Ask Keel</span>
            </button>
            <button
              onClick={() => { if (consentAI) voice.talk(); else setChatOpen(true); }}
              data-testid="header-talk"
              aria-label={consentAI ? 'Talk to Keel by voice' : 'Voice needs AI analysis — open the chat to allow it'}
              title={consentAI ? 'Talk to Keel by voice' : 'Allow AI analysis in the chat first'}
              className="relative h-8 px-2.5 bg-[#0a0a0a] text-white hover:bg-[#e2452a] text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
            >
              <Mic className="w-3 h-3" aria-hidden="true" />
              <span className="hidden lg:inline">{voiceState.phase === 'listening' ? 'Listening…' : voiceState.phase === 'speaking' ? 'Speaking' : 'Talk to Keel'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Intent banner — rule-based, consent-gated personalization signal */}
      <IntentBanner />

      {/* ======================================================== */}
      {/* 2. MOBILE MENU DRAWER                                    */}
      {/* ======================================================== */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black z-50"
            />
            
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              aria-label="Menu"
              className="fixed top-0 bottom-0 left-0 w-80 max-w-[85vw] bg-white z-50 flex flex-col overflow-hidden border-r border-[#0a0a0a]"
            >
              <div className="px-5 py-[18px] flex items-center justify-between border-b border-[#e3e3e3]">
                <CuasarLogo size="sm" showSubtitle={true} />
                <button onClick={() => setMobileMenuOpen(false)} className="p-2 -mr-2 hover:bg-[#f4f4f4] cursor-pointer transition-colors" aria-label="Close menu">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto text-xs text-[#0a0a0a]">
                <p className="k px-5 pt-5 pb-2">Sections</p>
                <div>
                  {navItems.map((item, i) => (
                    <button
                      key={item.key}
                      onClick={() => { item.go(); setMobileMenuOpen(false); }}
                      aria-current={item.active ? 'page' : undefined}
                      className={cn(
                        "w-full grid grid-cols-[36px_minmax(0,1fr)] items-center px-5 py-3 text-left border-b border-[#e3e3e3] text-[13px] transition-colors cursor-pointer",
                        item.active ? "bg-[#0a0a0a] text-white" : "hover:bg-[#f4f4f4]"
                      )}
                    >
                      <span className={cn("font-mono text-[11px]", item.active ? "text-[#ff8a6b]" : "text-[#616161]")}>{String(i + 1).padStart(2, '0')}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>

                {isStaff && (
                  <div className="p-5">
                    <button
                      onClick={() => { setMobileMenuOpen(false); openVideoVisit('patient', activeUser); }}
                      className="w-full h-10 bg-[#0a0a0a] hover:bg-[#e2452a] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" aria-hidden="true" /> Start Video Visit
                    </button>
                  </div>
                )}

                <p className="k px-5 pb-2">Switch persona</p>
                <div className="border-t border-[#e3e3e3]">
                  {(activeUser.demo ? SYNTHETIC_USERS : [activeUser]).map(u => (
                    <button
                      key={u.id}
                      onClick={() => { select(u); setMobileMenuOpen(false); }}
                      className={cn(
                        "w-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-2.5 text-left text-xs border-b border-[#e3e3e3] cursor-pointer transition-colors",
                        activeUser.id === u.id ? "bg-[#0a0a0a] text-white" : "hover:bg-[#f4f4f4]"
                      )}
                    >
                      <span className="truncate font-medium">{u.name}</span>
                      <span className={cn("font-mono text-[10px] uppercase tracking-[0.06em]", activeUser.id === u.id ? "text-[#ff8a6b]" : "text-[#616161]")}>{u.lifestylePersona.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* 4. MAIN CONTENT CONTAINER                                */}
      {/* ======================================================== */}
      <main className="flex-1 max-w-[1540px] w-full mx-auto p-3 sm:p-5 md:p-8">
      <React.Suspense fallback={<SectionLoading />}>
        {activeTab === 'marketplace' && (
          <Marketplace 
            user={activeUser} 
            initialDepartment={marketplaceDepartment}
            onAddToCart={handleAddProductsToCart}
            onOpenCart={() => setCartOpen(true)}
            cartIds={cartItems.map(item => item.product.id)}
          />
        )}
        {activeTab === 'supplements' && (
          <div className="space-y-8 pb-8">
            <KeelPacks cartIds={cartItems.map(i => i.product.id)} user={activeUser} onAddToCart={handleAddProductsToCart} />
            <SupplementManager onUpdateInventory={inventory => handleUpdateUserData({ inventory })} onCheck={completed => handleUpdateUserData({ completed })} user={activeUser} onAddToCart={handleAddProductsToCart} />
            <section aria-labelledby="regimen-autodelivery" className="space-y-2">
              <h2 id="regimen-autodelivery" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                <Repeat className="w-4 h-4 text-stone-400" aria-hidden="true" />
                Auto-deliveries &amp; buy more
              </h2>
              <p className="text-xs text-stone-400">
                Test auto-delivery schedules here. Nothing ships and no charges recur.
              </p>
              <SubscriptionsPanel onChange={subscriptions => handleUpdateUserData({ subscriptions })} user={activeUser} onAddToCart={handleAddProductsToCart} products={activeUser.inventory} />
            </section>
          </div>
        )}
        {activeTab === 'trends' && (
          <p className="p-4 bg-amber-50">
            {activeUser.demo
              ? 'Illustrative trends only · Independent sample data, excluded from the daily plan.'
              : 'Trends are shown on the fictional demo profiles only (independent sample data). Nothing on this tab feeds the daily plan.'}
          </p>
        )}
        {activeTab === 'trends' && activeUser.demo && (
          <BiomarkerTrends
            user={activeUser}
            onAddToCart={handleAddProductsToCart}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'research' && <PerformanceResearch />}
        {activeTab === 'command' && (
          <CommandCenter
            brain={brain}
            aiConsented={consentAI}
            onOpenConsent={() => setActiveTab('consent')}
            onOpenChat={() => setChatOpen(true)}
          />
        )}
        {activeTab === 'profile' && (
          <div className="space-y-10 pb-8">
            {/* PROFILE 1-4: personal info, device connections, readiness vitals,
               blood panels & medical records — all sub-tabs inside UserProfileTab */}
            {saveError && <p role="alert">{saveError}</p>}
            <UserProfileTab
              onChat={() => setChatOpen(true)}
              onRegimen={() => setActiveTab("supplements")}
              user={activeUser}
              readings={sync ? latestReadings : null}
              onUpdateUser={handleUpdateUserData}
              onAddToCart={handleAddProductsToCart}
              onNavigateToMarketplace={() => {
                setActiveTab('marketplace');
                setMarketplaceDepartment('diagnostics');
              }}
            />

          </div>
        )}

        {activeTab === 'cart' && (
          <CartPage
            user={activeUser}
            cartItems={cartItems}
            packs={packs}
            onAddToCart={handleAddProductsToCart}
            onUpdateQuantity={handleUpdateCartQuantity}
            onToggleSubscription={handleToggleCartSubscription}
            onRemoveItem={handleRemoveCartItem}
            onCheckout={() => setCartOpen(true)}
            onExplore={() => { setActiveTab('marketplace'); setMarketplaceDepartment('all'); }}
          />
        )}
        {activeTab === 'community' && <CommunityConnect user={activeUser} onEvaluateWithAi={handleEvaluateGroupMessage} />}
        {activeTab === 'consent' && (
          <ConsentCenter
            user={activeUser}
            staff={isStaff}
            onStartVideoVisit={isStaff ? () => openVideoVisit('patient', activeUser) : undefined}
          />
        )}
        {activeTab === 'admin' && isStaff && (
          <AdminPatientMonitor
            currentUser={activeUser}
            onStartVisit={(patient) => openVideoVisit('clinician', patient)}
            onNavigateToConsent={() => setActiveTab('consent')}
          />
        )}
        {activeTab === 'operator' && isStaff && <InsightsDashboard />}
      </React.Suspense>
      </main>
      </div>

      {/* ======================================================== */}
      {/* 5. SLIDE-OVER CART DRAWER                                */}
      {/* ======================================================== */}
      <CartDrawer 
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cartItems={cartItems}
        packs={packs}
        onUpdateQuantity={handleUpdateCartQuantity}
        onToggleSubscription={handleToggleCartSubscription}
        onRemoveItem={handleRemoveCartItem}
        onPurchased={handlePurchased}
        onDemoOrder={order => handleUpdateUserData({
          orders: [order, ...(activeUser.orders ?? [])],
          subscriptions: [
            ...(activeUser.subscriptions ?? []),
            ...cartItems.filter(line => line.isSubscription).map(line => ({
              id: crypto.randomUUID(), product_id: line.product.id, product_name: line.quantity + ' × ' + line.product.name,
              dosage: null, cadence_days: Number(line.frequency), status: 'active' as const,
              next_delivery: format(addDays(new Date(), Number(line.frequency)), 'yyyy-MM-dd'),
            })),
          ],
        })}
        onClearCart={handleClearCart}
        user={activeUser}
      />

      {/* ======================================================== */}
      {/* 6. FLOATING ASSISTANT BUTTON (Desktop)                   */}
      {/* ======================================================== */}
      <AnimatePresence>
        {!chatOpen && (
          <motion.button
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            onClick={() => setChatOpen(true)}
            className={cn(
              'hidden md:flex fixed right-6 bottom-6 z-40 text-white px-4 h-10 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors cursor-pointer',
              coachNudge
                ? 'bg-[#0a0a0a] hover:bg-[#e2452a] ring-2 ring-orange-500 ring-offset-2 animate-pulse'
                : 'bg-[#0a0a0a] hover:bg-[#e2452a]'
            )}
          >
            <MessageSquare className={cn('w-3.5 h-3.5', coachNudge ? 'text-white' : 'text-white/70')} aria-hidden="true" />
            <span>{coachNudge ? 'Quasar Keel has a suggestion — chat now' : 'Ask Keel'}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* 7. KEEL CHAT — typed and voice share one conversation          */}
      {/* ======================================================== */}
      <AnimatePresence>
        {chatOpen && (
          <motion.aside
            initial={{ x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            role="dialog"
            aria-modal="true"
            aria-label="Keel assistant"
            className="fixed right-0 top-0 bottom-0 w-full sm:w-96 md:w-[420px] bg-white z-50 border-l border-[#0a0a0a] overflow-hidden"
          >
            <KeelChat
              brain={brain}
              user={activeUser}
              onClose={() => setChatOpen(false)}
              onOpenConsent={() => { setChatOpen(false); setActiveTab('consent'); }}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* 8. SAFETY / EMERGENCY PROTOCOL MODAL                     */}
      {/* ======================================================== */}
      <AnimatePresence>
        {emergencyModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-[#e3e3e3] space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#e3e3e3]">
                <div className="flex items-center gap-2 text-red-600">
                  <AlertTriangle className="w-5 h-5" />
                  <h3 className="font-bold text-sm text-[#0a0a0a]">
                    Clinical Safety &amp; Emergency Protocol
                  </h3>
                </div>
                <button 
                  onClick={() => setEmergencyModalOpen(false)}
                  className="p-1 text-stone-500 hover:text-[#0a0a0a] rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-red-500/10 border border-red-500/25 p-3.5 rounded-xl text-xs text-red-600 space-y-1">
                <p className="font-semibold">
                  For acute symptoms including severe chest pain, shortness of breath, sudden numbness, or loss of consciousness:
                </p>
                <p className="text-[11px] opacity-90">
                  Call emergency dispatch (911 in the US) immediately. Digital wellness telemetry is not a substitute for emergency medicine.
                </p>
              </div>

              <div className="space-y-2 text-xs text-stone-400">
                <span className="font-semibold text-[#0a0a0a] block">Emergency Resources:</span>
                <div className="space-y-1.5">
                  <div className="p-2.5 bg-white rounded-lg border border-[#e3e3e3] flex items-center justify-between">
                    <span>Immediate Emergency Dispatch:</span>
                    <a href="tel:911" className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded font-semibold flex items-center gap-1 text-xs">
                      <PhoneCall className="w-3 h-3" /> Call 911
                    </a>
                  </div>
                  <div className="p-2.5 bg-white rounded-lg border border-[#e3e3e3] flex items-center justify-between">
                    <span>24/7 Clinical Triage Line:</span>
                    <span className="font-mono font-semibold text-[#0a0a0a]">1-800-BIO-HACK</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setEmergencyModalOpen(false)}
                className="w-full py-2 bg-[#0a0a0a] hover:bg-[#e2452a] text-white rounded-lg text-xs font-semibold transition-colors"
              >
                Close Safety Guide
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* 10. TELEMEDICINE VIDEO VISIT OVERLAY                      */}
      {/* ======================================================== */}
      {videoVisit && (
        <React.Suspense fallback={null}>
          <TelemedicineVisit
            mode={videoVisit.mode}
            patient={videoVisit.patient}
            onClose={() => setVideoVisit(null)}
          />
        </React.Suspense>
      )}

      {/* ======================================================== */}
      {/* 11. FIRST-RUN PRIVACY & CONSENT GATE                      */}
      {/* ======================================================== */}
      <FirstRunConsent demo={!authUser && !!activeUser.demo && new URLSearchParams(location.search).get("demo") === "1"} />

      {showOnboarding && authUser && (
        <FirstVisitOnboarding
          userName={activeUser.name}
          onFinish={() => {
            try { localStorage.setItem('cx_onboarded_' + authUser.id, '1'); } catch { /* noop */ }
            setShowOnboarding(false);
          }}
          onNavigate={() => setActiveTab('profile')}
        />
      )}

      {/* ======================================================== */}
      {/* 12. TESTER FEEDBACK BUTTON (bottom-left, never overlaps   */}
      {/*     the AI orb in the bottom-right)                       */}
      {/* ======================================================== */}
      <FeedbackButton page={activeTab} />

      {/* ======================================================== */}
      {/* 9. MOBILE BOTTOM NAVIGATION DOCK                         */}
      {/* ======================================================== */}
      <nav aria-label="Primary" className="md:hidden fixed bottom-0 left-0 right-0 h-14 bg-white border-t border-[#0a0a0a] z-40 flex items-center">
        {[
          { tab: 'profile', label: 'Profile', icon: User, active: activeTab === 'profile', go: () => setActiveTab('profile') },
          { tab: 'supplements', label: 'Regimen', icon: Pill, active: activeTab === 'supplements', go: () => setActiveTab('supplements') },
          { tab: 'cart', label: 'Cart', icon: ShoppingCart, active: activeTab === 'cart', go: () => setActiveTab('cart') },
          { tab: 'marketplace', label: 'Market', icon: ShoppingBag, active: activeTab === 'marketplace', go: () => setActiveTab('marketplace') },
        ].map((item, i) => {
          const Icon = item.icon;
          return (
            <React.Fragment key={item.tab}>
              {i === 2 && (
                <button
                  onClick={() => setChatOpen(true)}
                  className="relative flex flex-col items-center justify-center -mt-4 w-10 h-10 bg-[#0a0a0a] text-white active:scale-95 transition-transform cursor-pointer flex-shrink-0 before:absolute before:-inset-1 before:content-['']"
                  title="Chat with Keel — choose Talk to Keel inside for voice"
                  aria-label="Chat with Keel"
                >
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                onClick={item.go}
                aria-current={item.active ? 'page' : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center flex-1 h-full gap-0.5 transition-colors cursor-pointer",
                  item.active ? "text-[#0a0a0a]" : "text-[#757575] hover:text-[#0a0a0a]"
                )}
              >
                {item.active && <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[3px] bg-[#e2452a]" aria-hidden="true" />}
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </nav>
    </div>
  );
}
