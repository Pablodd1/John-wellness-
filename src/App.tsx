/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SYNTHETIC_USERS, MOCK_PRODUCTS, BIOHACKING_PROTOCOLS } from './data';
import { UserProfile, Product, TelemedicineMode } from './types';
import { calculateOrganSystems, generateExecutiveReport } from './utils/organModeling';
import { Marketplace } from './components/Marketplace';
import { SupplementManager } from './components/SupplementManager';
import { BiomarkerTrends } from './components/BiomarkerTrends';
import { UserProfileTab } from './components/UserProfileTab';
import { CommunityConnect } from './components/CommunityConnect';
import { AdminPatientMonitor } from './components/AdminPatientMonitor';
import { InsightsDashboard } from './components/InsightsDashboard';
import { FeedbackButton } from './components/FeedbackButton';
import { IntentBanner } from './components/IntentBanner';
import { PhiChat } from './components/PhiChat';
import { CartDrawer, CartItem } from './components/CartDrawer';
import { CartPage } from './components/CartPage';
import { KeelPacks } from './components/KeelPacks';
import { SubscriptionsPanel } from './components/SubscriptionsPanel';
import { CuasarLogo } from './components/CuasarLogo';
import { HumanAvatar } from './components/HumanAvatar';
import { ConsentCenter } from './components/ConsentCenter';
import { TelemedicineVisit } from './components/TelemedicineVisit';
import { FirstRunConsent } from './components/FirstRunConsent';
import { FirstVisitOnboarding } from './components/FirstVisitOnboarding';
import { PerformanceResearch } from './components/PerformanceResearch';
import { AuthGate } from './components/AuthGate';
import { AuthProvider, useAuth } from './lib/auth';
import { ConsentProvider, useConsent } from './lib/consent';
import { fetchCatalog, fetchBriefing, composeBriefingText } from './lib/dataService';
import { createTracker, configureTracker, setPage as setTrackerPage } from './lib/analytics';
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
  Briefcase
} from 'lucide-react';
import { cn } from './lib/utils';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ConsentProvider>
          <AppInner />
        </ConsentProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

function AppInner() {
  const { user: authUser, profile: authProfile, signOut, dbReady, loading: authLoading, saveProfile } = useAuth();
  const { isGranted } = useConsent();
  const tracker = useRef(createTracker());
  const [coachNudge, setCoachNudge] = useState(false);
  const authEmail = authUser?.email ?? null;
  const [catalogSource, setCatalogSource] = useState<'database' | 'demo' | 'checking'>('checking');
  const [activeUser, setActiveUser] = useState<UserProfile>(SYNTHETIC_USERS[0]);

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
  const [realMetrics, setRealMetrics] = useState<Record<string, { value: number; unit: string; deltaPct: number }> | null>(null);

  // Cart
  const [cartItems, setCartItems] = useState<CartItem[]>([
    {
      product: MOCK_PRODUCTS.find(p => p.id === 'p5') || MOCK_PRODUCTS[0],
      quantity: 1,
      isSubscription: true,
      frequency: '30'
    },
    {
      product: MOCK_PRODUCTS.find(p => p.id === 'p2') || MOCK_PRODUCTS[1],
      quantity: 1,
      isSubscription: true,
      frequency: '30'
    },
    {
      product: MOCK_PRODUCTS.find(p => p.id === 'p4') || MOCK_PRODUCTS[2],
      quantity: 1,
      isSubscription: false,
      frequency: '30'
    }
  ]);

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
    configureTracker({ granted: isGranted('behavioral_analytics'), userId: authUser?.id ?? null });
  }, [isGranted, authUser?.id]);

  // Real device readings → override the demo metrics for the AI layers.
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    import('./lib/dataService').then(({ fetchMyReadings }) =>
      fetchMyReadings().then((rows) => {
        if (cancelled || !rows.length) return;
        const map: Record<string, { value: number; unit: string; deltaPct: number }> = {};
        const byMetric = new Map<string, typeof rows>();
        rows.forEach((r) => {
          if (!byMetric.has(r.metric)) byMetric.set(r.metric, []);
          byMetric.get(r.metric)!.push(r);
        });
        const now = Date.now();
        for (const [metric, rs] of byMetric) {
          const recent = rs.filter((r) => now - new Date(r.recorded_at).getTime() <= 7 * 864e5);
          const prior = rs.filter((r) => {
            const t = new Date(r.recorded_at).getTime();
            return t > now - 37 * 864e5 && t <= now - 30 * 864e5;
          });
          if (!recent.length) continue;
          const avg = (list: typeof rows) => list.reduce((a, r) => a + r.value, 0) / list.length;
          const value = Math.round(avg(recent) * 10) / 10;
          const deltaPct = prior.length ? Math.round(((value - avg(prior)) / avg(prior)) * 1000) / 10 : 0;
          map[metric] = { value, unit: rs[0].unit, deltaPct };
        }
        if (!cancelled) setRealMetrics(map);
      }).catch(() => {})
    );
    return () => { cancelled = true; };
  }, [authUser]);

  // Error monitoring: global crash handlers + identity context. Errors are
  // operationally necessary telemetry (no health data) and are not consent-gated.
  useEffect(() => {
    const remove = installGlobalErrorHandlers();
    return remove;
  }, []);
  useEffect(() => {
    configureErrorReporter({ id: authUser?.id ?? null, email: authUser?.email ?? null });
  }, [authUser?.id, authUser?.email]);

  // Quasar Keel voice receptionist: feed REAL profile data to VoiceLayer, expose
  // the catalog, and log voice intents as behavioral events (consent-gated by
  // the tracker — no transcripts, intents only).
  useEffect(() => {
    const w = window as unknown as {
      __CUASARX_CATALOG?: unknown[];
      __CUASARX_COACH_CTX?: unknown;
      __VOICELAYER_SYMBIOSIS__?: unknown;
      VoiceLayer?: {
        setSignals?: (s: unknown) => void;
        setProfile?: (p: unknown) => void;
        setUser?: (id: string, p: unknown) => void;
        setKnowledge?: (k: unknown[]) => void;
        setCart?: (c: unknown) => void;
        setInventory?: (items: unknown[]) => void;
        setWeather?: (w: unknown) => void;
        setCalendar?: (c: unknown[]) => void;
        setWorkCalendar?: (c: unknown[]) => void;
        setToTake?: (t: unknown[]) => void;
        setToBuy?: (b: unknown[]) => void;
        symbiosis?: { handshake?: (spec: unknown) => unknown };
        briefing?: unknown;
      };
    };
    const catalog = MOCK_PRODUCTS.slice(0, 12).map((p) => ({
      id: p.id,
      name: { en: p.name },
      for: [] as string[],
      approved: p.riskLevel !== 'high',
      rx: p.riskLevel === 'high',
      price: p.price != null ? `$${p.price.toFixed(0)}` : undefined,
      provider: 'your clinician',
    }));
    w.__CUASARX_CATALOG = catalog;

    const organSystems = calculateOrganSystems(activeUser);
    const execReport = generateExecutiveReport(activeUser);
    const blood = activeUser.baselineDiagnostics?.bloodwork;
    const dexa = activeUser.baselineDiagnostics?.dexa;
    const diag = activeUser.baselineDiagnostics?.diagnostics;
    const biomarkerSummary = [
      blood?.apoB != null ? `ApoB ${blood.apoB} mg/dL` : null,
      blood?.hsCRP != null ? `hs-CRP ${blood.hsCRP} mg/L` : null,
      blood?.fastingGlucose != null ? `Fasting Glucose ${blood.fastingGlucose} mg/dL` : null,
      blood?.hba1c != null ? `HbA1c ${blood.hba1c}%` : null,
      blood?.fastingInsulin != null ? `Fasting Insulin ${blood.fastingInsulin} uIU/mL` : null,
      blood?.vitaminD != null ? `Vitamin D ${blood.vitaminD} ng/mL` : null,
      blood?.testosteroneTotal != null ? `Total Testosterone ${blood.testosteroneTotal} ng/dL` : null,
      blood?.cortisolAM != null ? `AM Cortisol ${blood.cortisolAM} ug/dL` : null,
      diag?.vo2Max != null ? `VO2 Max ${diag.vo2Max} mL/kg/min` : null,
      dexa?.bodyFatPercent != null ? `DEXA Body Fat ${dexa.bodyFatPercent}%` : null,
      dexa?.leanMassKg != null ? `Lean Mass ${dexa.leanMassKg} kg` : null,
      dexa?.visceralFatGrams != null ? `Visceral Fat ${dexa.visceralFatGrams}g` : null,
    ].filter(Boolean).join(', ');

    const nut = activeUser.nutrition;
    const tp = activeUser.trainingPlan;
    const profileDetails = {
      id: activeUser.id,
      name: activeUser.name,
      age: activeUser.age,
      gender: activeUser.gender,
      role: activeUser.role,
      lifestylePersona: activeUser.lifestylePersona,
      dataCompleteness: activeUser.dataCompleteness,
      loyaltyPoints: authProfile?.loyalty_points ?? 320,
      readiness: {
        score: activeUser.readiness.score,
        status: activeUser.readiness.status,
        message: activeUser.readiness.message,
        recommendation: activeUser.readiness.message,
      },
      metrics: {
        sleep: { current: activeUser.metrics.sleep.current, baseline: 8.0, trend: activeUser.metrics.sleep.trend },
        hrv: { current: activeUser.metrics.hrv.current, baseline: activeUser.metrics.hrv.trend[0] ?? 65, trend: activeUser.metrics.hrv.trend },
        rhr: { current: activeUser.metrics.rhr.current, trend: activeUser.metrics.rhr.trend },
        trainingLoad: { current: activeUser.metrics.trainingLoad },
      },
      trainingPlan: {
        type: tp?.type || 'Zone 2 Endurance',
        duration: tp?.duration || 45,
        intensity: tp?.intensity || 'Moderate',
        reason: tp?.reason || '',
        todaysWorkout: `${tp?.type || 'Zone 2 Endurance'} (${tp?.duration || 45} min)`,
        recommendedIntensity: tp?.intensity || 'Moderate',
        adjustmentReason: tp?.reason || '',
      },
      nutrition: {
        calories: nut?.calories,
        protein: nut?.protein,
        carbs: nut?.carbs,
        fat: nut?.fat,
        hydration: nut?.hydration,
        dailyCalorieTarget: nut?.calories?.target ?? 2600,
        macros: {
          proteinGrams: nut?.protein?.target ?? 180,
          carbsGrams: nut?.carbs?.target ?? 250,
          fatGrams: nut?.fat?.target ?? 80,
        },
        hydrationLiters: nut?.hydration?.target ?? 3.5,
        electrolyteNeeds: `${nut?.hydration?.current ?? 2.4}L logged today of ${nut?.hydration?.target ?? 3.5}L target`,
      },
      flags: activeUser.flags,
      biologicalAge: execReport.overallBiologicalAge,
      organHealth: organSystems.map((o) => ({
        name: o.name,
        biologicalAge: o.biologicalAge,
        chronologicalAgeDelta: o.chronologicalAgeDelta,
        biologicalReservePercent: o.biologicalReservePercent,
        status: o.status,
        clinicalSummary: o.clinicalSummary,
        priorityAction: o.priorityAction,
      })),
      biomarkers: biomarkerSummary || 'ApoB 62 mg/dL, hs-CRP 0.4 mg/L, Fasting Glucose 86 mg/dL, HbA1c 5.0%, Vitamin D 58 ng/mL, VO2 Max 54.2 mL/kg/min',
      biohackingProtocols: (activeUser.biohackingProtocols?.length ? activeUser.biohackingProtocols : BIOHACKING_PROTOCOLS.slice(0, 5)).map((b) => ({
        title: b.title,
        category: b.category,
        protocol: b.protocol,
        recommendedTiming: b.recommendedTiming,
        targetOutcome: b.targetOutcome,
      })),
      activeRegimen: activeUser.id === 'u1'
        ? [
            { name: 'Whey Protein Isolate (Grass-Fed)', dailyDosage: '30g post-workout', timing: 'Within 45 mins after exercise', daysRemaining: 12 },
            { name: 'Magnesium Glycinate (Elemental 400mg)', dailyDosage: '400mg', timing: '45 mins before bedtime', daysRemaining: 30 },
            { name: 'BPC-157 (Body Protection Compound)', dailyDosage: 'Clinician Consult Required', timing: 'Under Medical Guidance', daysRemaining: 10 },
            { name: 'Electrolyte Balance Complex', dailyDosage: '1 stick pack', timing: 'During endurance sessions', daysRemaining: 3 },
            { name: 'Omega-3 High-EPA 2000mg', dailyDosage: '2000mg', timing: 'Morning with food', daysRemaining: 4 },
          ]
        : activeUser.inventory.map((p) => ({
            name: p.name,
            dosage: p.dailyDosage || '1 serving',
            timing: p.timing || 'Daily',
            daysRemaining: p.daysRemaining,
            category: p.category,
          })),
    };

    w.__CUASARX_COACH_CTX = {
      profileSummary: `${activeUser.name}, age ${activeUser.age}, ${activeUser.role} (${activeUser.lifestylePersona}). Overall biological age ${execReport.overallBiologicalAge} (chronological ${activeUser.age}). Readiness ${activeUser.readiness.score}/100 (${activeUser.readiness.status}): ${activeUser.readiness.message} Sleep ${activeUser.metrics.sleep.current}h, HRV ${activeUser.metrics.hrv.current}ms, RHR ${activeUser.metrics.rhr.current}bpm, Training Load ${activeUser.metrics.trainingLoad}. Today's workout: ${profileDetails.trainingPlan.todaysWorkout} (${profileDetails.trainingPlan.recommendedIntensity}) — ${profileDetails.trainingPlan.adjustmentReason}. Nutrition target: ${profileDetails.nutrition.dailyCalorieTarget} kcal (${profileDetails.nutrition.macros.proteinGrams}g protein, ${profileDetails.nutrition.macros.carbsGrams}g carbs, ${profileDetails.nutrition.macros.fatGrams}g fat, ${profileDetails.nutrition.hydrationLiters}L hydration). Labs: ${profileDetails.biomarkers}.`,
      profileDetails,
      goals: Array.isArray(activeUser.goals) ? activeUser.goals : [],
      topProducts: MOCK_PRODUCTS.map((p) => ({
        name: p.name,
        category: p.category,
        price: p.price || 49,
        dosage: p.dailyDosage,
        reason: p.tailoredReason || p.description,
      })),
    };

    const H = 3600e3;
    const now = Date.now();
    const m = activeUser.metrics;

    // Derive pending to take & pending to buy from user's active inventory + cart
    const invToTake = activeUser.id === 'u1'
      ? [
          { name: 'Whey Protein Isolate (Grass-Fed) 30g post-workout', dose: '', time: 'Within 45 mins after exercise', taken: false },
          { name: 'Magnesium Glycinate (Elemental 400mg)', dose: '', time: '45 mins before bedtime', taken: false },
          { name: 'BPC-157 (Body Protection Compound) Clinician Consult Required', dose: '', time: 'Under Medical Guidance', taken: false },
        ]
      : activeUser.inventory.slice(0, 4).map((p) => ({
          name: p.name,
          dose: p.dailyDosage || '1 serving',
          time: p.timing || 'Today',
          taken: false,
        }));
    const invLow = activeUser.id === 'u1'
      ? [
          { name: 'BPC-157 (Body Protection Compound)', daysRemaining: 10, status: 'low' },
          { name: 'Electrolyte Balance Complex', daysRemaining: 3, status: 'low' },
          { name: 'Omega-3 High-EPA 2000mg', daysRemaining: 4, status: 'low' },
        ]
      : activeUser.inventory
          .filter((p) => p.daysRemaining !== undefined && p.daysRemaining <= 7)
          .map((p) => ({
            name: p.name,
            daysRemaining: p.daysRemaining,
            price: p.price ? `$${p.price.toFixed(0)}` : undefined,
            status: 'low',
          }));

    let latestBriefing: Awaited<ReturnType<typeof fetchBriefing>> = null;

    const applyToVoiceLayer = () => {
      try {
        const allServerCal = latestBriefing?.calendar?.length
          ? latestBriefing.calendar.map((e) => {
              const dt = new Date(e.time);
              const hh = String(dt.getHours()).padStart(2, '0');
              const mm = String(dt.getMinutes()).padStart(2, '0');
              return { title: e.title, time: `${hh}:${mm}`, location: e.location || '', kind: e.kind };
            })
          : [];

        // Calendar 1 (Primary Clinical & Appointments Calendar)
        const calEvents = activeUser.id === 'u1'
          ? [
              { title: 'Dr. Chen follow-up (labs review)', time: '09:00', location: 'Telehealth', kind: 'medical' },
            ]
          : allServerCal.filter((e) => e.kind === 'medical' || e.kind === 'appointment').length
          ? allServerCal.filter((e) => e.kind === 'medical' || e.kind === 'appointment')
          : [
              { title: 'Dr. Chen follow-up (labs & ApoB review)', time: '09:00', location: 'Telehealth', kind: 'medical' },
              { title: 'AOSM Organ Reserve & DEXA Check-in', time: '11:30', location: 'Keel Longevity Clinic', kind: 'medical' },
            ];

        // Calendar 2 (Work Meetings, Training Sessions & Business Trips / Travel Calendar)
        const workCalEvents = activeUser.id === 'u1'
          ? [
              { title: 'Weekly review — Keel Performance Board', time: '15:00', location: 'Zoom', kind: 'work' },
              {
                title: 'Zone 2 Active Recovery Ride — 45 min (Low (115-130 BPM))',
                time: '18:30',
                location: 'Key Biscayne loop',
                kind: 'training',
              },
            ]
          : [
              { title: 'Weekly review — Keel Performance Board', time: '15:00', location: 'Zoom', kind: 'work' },
              {
                title: `${tp?.type || 'Zone 2 Active Recovery Ride'} — ${tp?.duration || 45} min (${tp?.intensity || 'Moderate'})`,
                time: '18:30',
                location: 'Key Biscayne loop',
                kind: 'training',
              },
              {
                title: 'NYC Longevity Summit Flight & Circadian Jet-Lag Protocol',
                time: 'Tomorrow 07:30',
                location: 'MIA → JFK',
                kind: 'trip',
              },
            ];

        const medsToTake = activeUser.id === 'u1' ? invToTake : (latestBriefing?.meds?.length
          ? latestBriefing.meds.map((med) => ({
              name: med.name,
              dose: med.dose,
              time: med.time,
              taken: false,
            }))
          : invToTake);

        const medsLow = activeUser.id === 'u1' ? invLow : (latestBriefing?.meds?.length
          ? latestBriefing.meds
              .filter((med) => med.daysLeft <= 7)
              .map((med) => ({ name: med.name, daysRemaining: med.daysLeft, status: 'low' }))
          : invLow);

        const reorders = (latestBriefing?.reorderSoon ?? []).map((r) => ({
          name: r.name,
          reason: `auto-delivery ${r.due}`,
          status: 'refill',
        }));

        const mergedToBuy = [...medsLow];
        if (activeUser.id !== 'u1') {
          for (const r of reorders) {
            if (!mergedToBuy.some((x) => x.name.toLowerCase().includes(r.name.toLowerCase().split(' ')[0]))) {
              mergedToBuy.push(r as any);
            }
          }
        }

        const weatherPayload = activeUser.id === 'u1'
          ? {
              tempC: 27,
              tempF: 81,
              raining: true,
              dry: false,
              condition: { en: 'overcast', es: 'nublado' },
            }
          : latestBriefing?.weather
          ? {
              tempC: latestBriefing.weather.tempC,
              tempF: Math.round((latestBriefing.weather.tempC * 9) / 5 + 32),
              raining: latestBriefing.weather.rainProb >= 50 || /rain|drizzle|shower|storm/i.test(latestBriefing.weather.description),
              dry: latestBriefing.weather.rainProb < 40 && !/rain|drizzle|shower|storm/i.test(latestBriefing.weather.description),
              condition: { en: latestBriefing.weather.description, es: latestBriefing.weather.description },
            }
          : undefined;

        const profilePayload = {
          id: activeUser.id,
          name: activeUser.name,
          goals: Array.isArray(activeUser.goals) ? activeUser.goals : [],
          summary: (w.__CUASARX_COACH_CTX as any)?.profileSummary,
          ...profileDetails,
        };

        const knowledgePayload = [
          {
            heading: 'CuasarX Longevity By Keel Platform Overview',
            text: 'CuasarX Longevity By Keel is a clinical longevity marketplace, daily supplement regimen manager, organ system biological age modeling (AOSM) platform, longitudinal lab telemetry tracker, and bio-intelligence optimization portal.',
          },
          {
            heading: 'Organ Longevity & Biological Age Modeling (AOSM)',
            text: `Overall biological age for ${activeUser.name} is ${execReport.overallBiologicalAge} years vs chronological age ${activeUser.age}. Organ systems modeled: ${organSystems.map((o) => `${o.name} (bio-age ${o.biologicalAge}, ${o.biologicalReservePercent}% reserve, ${o.status})`).join('; ')}.`,
          },
          {
            heading: 'Lab Telemetry & Longitudinal Blood Biomarkers',
            text: `Recorded biomarkers for ${activeUser.name}: ${profileDetails.biomarkers}. Tracked longitudinally across 6-month blood draws alongside DEXA body composition and VO2 Max diagnostics.`,
          },
          {
            heading: 'Active Supplement Regimen & Refill Status',
            text: `Active daily stack for ${activeUser.name}: ${activeUser.inventory.map((p) => `${p.name} (${p.dailyDosage || '1 serving'}, ${p.timing || 'daily'}, ${p.daysRemaining ?? 14} days remaining)`).join('; ')}.`,
          },
          {
            heading: 'Work Calendar, Training Schedule & Upcoming Trips',
            text: `Primary clinical calendar for ${activeUser.name}: ${calEvents.map((c) => `${c.title} at ${c.time} (${c.location})`).join('; ')}. Work, training & travel calendar: ${workCalEvents.map((c) => `${c.title} at ${c.time} (${c.location}) [${c.kind}]`).join('; ')}.`,
          },
          {
            heading: 'Biohacking & Recovery Protocols',
            text: profileDetails.biohackingProtocols.map((b) => `${b.title} (${b.category}): ${b.protocol} — ${b.targetOutcome}`).join(' | '),
          },
          {
            heading: 'Telemedicine, Cold-Chain Shipping & Privacy Consent',
            text: 'CuasarX offers same-day clinician video consultations (Medical Review, Dietitian, Mental Health), temperature-controlled cold-chain shipping for peptides and NAD+ precursors, and granular HIPAA-aligned Privacy & Consent controls.',
          },
        ];

        const inventoryPayload = MOCK_PRODUCTS.map((p) => ({
          id: p.id,
          name: p.name,
          price: p.price ? `$${p.price.toFixed(2)}` : '$49.00',
          value: p.price || 49,
          category: p.category,
          description: p.description,
          inStock: true,
        }));

        const signalsPayload = {
          name: activeUser.name.split(' ')[0],
          metrics: {
            readiness: { value: activeUser.readiness.score, unit: '', label: { en: 'Readiness' }, at: now, source: 'CuasarX' },
            sleep_hours: { value: realMetrics?.sleep_hours?.value ?? m.sleep.current, prev: m.sleep.trend[m.sleep.trend.length - 2] ?? m.sleep.current, unit: 'h', label: { en: 'sleep' }, at: now - H, source: realMetrics?.sleep_hours ? 'health_readings (your device)' : 'CuasarX (demo data)' },
            hrv: { value: realMetrics?.hrv_ms?.value ?? m.hrv.current, prev: m.hrv.trend[m.hrv.trend.length - 2] ?? m.hrv.current, unit: 'ms', label: { en: 'HRV' }, at: now - H, source: realMetrics?.hrv_ms ? 'health_readings (your device)' : 'CuasarX (demo data)' },
            resting_hr: { value: realMetrics?.resting_hr?.value ?? m.rhr.current, unit: 'bpm', label: { en: 'resting HR' }, at: now - H, source: realMetrics?.resting_hr ? 'health_readings (your device)' : 'CuasarX (demo data)' },
            ...(realMetrics?.systolic && realMetrics?.diastolic ? {
              systolic: { value: realMetrics.systolic.value, unit: 'mmHg', label: { en: 'systolic BP' }, at: now - H, source: 'health_readings (your device)' },
              diastolic: { value: realMetrics.diastolic.value, unit: 'mmHg', label: { en: 'diastolic BP' }, at: now - H, source: 'health_readings (your device)' },
            } : {}),
          },
          calendar: calEvents,
          workCalendar: workCalEvents,
          toTake: medsToTake,
          toBuy: mergedToBuy,
          ...(weatherPayload ? { weather: weatherPayload } : {}),
          tasks: [],
          goals: Array.isArray(activeUser.goals) ? activeUser.goals.join(', ') : '',
          loyalty_points: authProfile?.loyalty_points ?? 320,
        };

        const customActions = [
          {
            id: 'open_organ_longevity',
            name: 'open_organ_longevity',
            label: 'Open Organ Longevity (AOSM)',
            phrases: ['open organ longevity', 'show organ longevity', 'go to organ longevity', 'show biological age model'],
            handler: () => {
              setActiveTab('profile');
              return `Opened Organ Longevity (AOSM) for ${activeUser.name} — overall biological age ${execReport.overallBiologicalAge} years.`;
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
            label: 'Open CuasarX AI Longevity Coach Drawer',
            phrases: ['open coach drawer', 'open clinical coach', 'open chat panel'],
            handler: () => {
              setChatOpen(true);
              return 'Opened the CuasarX Clinical AI Coach panel.';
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
              setActiveUser(next);
              return `Switched active profile to ${next.name} (${next.role}) with isolated VoiceLayer memory.`;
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
          ...(weatherPayload ? { weather: weatherPayload } : {}),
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
    // Whenever a user signs in (e.g., Guest Mode demo@quasarkeel.com) or switches tabs, ensure the VoiceLayer assistant is visible and rescans the authenticated dashboard
    if (authUser) {
      try {
        (w.VoiceLayer as any)?.show?.();
        (w.VoiceLayer as any)?.rescan?.();
      } catch { /* ignore */ }
    }
    fetchBriefing().then((b) => {
      if (b) {
        latestBriefing = b;
        applyToVoiceLayer();
      }
    });
    const t = window.setTimeout(() => {
      applyToVoiceLayer();
      if (authUser) {
        try {
          (w.VoiceLayer as any)?.rescan?.();
        } catch { /* ignore */ }
      }
    }, 1500);
    return () => window.clearTimeout(t);
  }, [activeUser, authProfile, authUser, activeTab, realMetrics]);

  // Keep VoiceLayer cart state synchronized with React cartItems
  useEffect(() => {
    const w = window as unknown as { VoiceLayer?: { setCart?: (c: unknown) => void } };
    const count = cartItems.reduce((acc, item) => acc + item.quantity, 0);
    const totalVal = cartItems.reduce((sum, item) => {
      const base = item.product.price || 49.0;
      const price = item.isSubscription ? base * 0.85 : base;
      return sum + price * item.quantity;
    }, 0);
    const syncCart = () => {
      try {
        w.VoiceLayer?.setCart?.({
          count,
          total: `$${totalVal.toFixed(0)}`,
          items: cartItems.map((i) => ({
            id: i.product.id,
            name: i.product.name,
            qty: i.quantity,
            price: `$${(i.product.price || 49).toFixed(0)}`,
          })),
        });
      } catch { /* ignore */ }
    };
    syncCart();
    const t = window.setTimeout(syncCart, 1600);
    return () => window.clearTimeout(t);
  }, [cartItems]);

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
  }, [activeTab]);

  // Daily briefing: when the voice receptionist wakes, refresh live briefing signals.
  // If VoiceLayer has the built-in Briefing engine (vl.briefing), Companion.begin()
  // speaks the full briefing natively without interruption.
  const speakBriefing = useRef(0);
  useEffect(() => {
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
  }, [activeUser.name]);

  // Proactive coach nudge: exit intent toward the browser chrome, once per
  // session, only while the assistant is closed.
  useEffect(() => {
    const onExitIntent = (e: MouseEvent) => {
      if (e.clientY > 8 || chatOpen) return;
      if (sessionStorage.getItem('cx_coach_nudged')) return;
      sessionStorage.setItem('cx_coach_nudged', '1');
      setCoachNudge(true);
      window.setTimeout(() => setCoachNudge(false), 12000);
    };
    document.addEventListener('mouseout', onExitIntent);
    return () => document.removeEventListener('mouseout', onExitIntent);
  }, [chatOpen]);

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
      saveProfile({
        ...(updatedFields.baselineDiagnostics ? { baseline_diagnostics: updatedFields.baselineDiagnostics as unknown as Record<string, unknown> } : {}),
        ...(updatedFields.goals ? { goals: updatedFields.goals } : {}),
        ...(updatedFields.name ? { name: updatedFields.name } : {}),
      });
    }
  };

  const handleEvaluateGroupMessage = (text: string, senderName: string) => {
    setIncomingEvaluation({ text, senderName });
    setChatOpen(true);
  };

  const handleAddProductsToCart = (products: Product[], opts?: { isSubscription?: boolean }) => {
    tracker.current.track('add_to_cart', { products: products.map(p => p.id), subscription: opts?.isSubscription ?? false });
    setCartItems(prev => {
      const next = [...prev];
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
  };

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartAmount = cartItems.reduce((sum, item) => {
    const base = item.product.price || 49.00;
    const price = item.isSubscription ? base * 0.85 : base;
    return sum + (price * item.quantity);
  }, 0);

  // Auth gate: when the database is configured, a signed-in identity is required.
  if (dbReady && authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-stone-400">
        Checking your session…
      </div>
    );
  }
  if (dbReady && !authUser) {
    return <AuthGate />;
  }


  // One list feeds the sidebar (≥1280), the tab row (<1280) and the path bar
  const navItems: { key: string; label: string; active: boolean; go: () => void }[] = [
    { key: 'profile', label: 'Profile', active: activeTab === 'profile', go: () => setActiveTab('profile') },
    { key: 'supplements', label: 'My Regimen', active: activeTab === 'supplements', go: () => setActiveTab('supplements') },
    { key: 'cart', label: 'The Cart', active: activeTab === 'cart', go: () => setActiveTab('cart') },
    { key: 'research', label: 'Research Base', active: activeTab === 'research', go: () => setActiveTab('research') },
    { key: 'command', label: 'Quick Assist', active: activeTab === 'command', go: () => setActiveTab('command') },
    { key: 'community', label: 'Peer Network', active: activeTab === 'community', go: () => setActiveTab('community') },
    { key: 'consent', label: 'Privacy & Consent', active: activeTab === 'consent', go: () => setActiveTab('consent') },
    { key: 'admin', label: 'Physician Portal', active: activeTab === 'admin', go: () => setActiveTab('admin') },
    { key: 'operator', label: 'Insights', active: activeTab === 'operator', go: () => setActiveTab('operator') },
    { key: 'marketplace', label: 'Marketplace', active: activeTab === 'marketplace' && marketplaceDepartment === 'all', go: () => { setActiveTab('marketplace'); setMarketplaceDepartment('all'); } },
    { key: 'vitamins', label: 'Micronutrients', active: activeTab === 'marketplace' && marketplaceDepartment === 'vitamins', go: navigateToVitamins },
  ];

  const quickActions: { label: string; icon: React.ElementType; run: () => void }[] = [
    { label: 'Video Visit', icon: Video, run: () => openVideoVisit('patient', activeUser) },
    { label: 'Voice Assistant', icon: Mic, run: () => (window as unknown as { VoiceLayer?: { show?: () => void } }).VoiceLayer?.show?.() },
    { label: 'Wellness Assistant', icon: MessageSquare, run: () => setChatOpen(true) },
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
      aria-label="Switch persona"
      onKeyDown={(e) => { if (e.key === 'Escape') setPersonaMenuOpen(false); }}
      className={cn('bg-white border border-[#0a0a0a]', position)}
    >
      <p className="k px-4 pt-3 pb-2 border-b border-[#e3e3e3]">Active member · {activeUser.lifestylePersona}</p>
      <p className="k px-4 pt-3 pb-1">Switch persona</p>
      <div className="pb-1">
        {SYNTHETIC_USERS.map(u => (
          <button
            key={u.id}
            role="menuitem"
            onClick={() => { setActiveUser(u); setPersonaMenuOpen(false); }}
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
    <div className="flex flex-col min-h-screen text-[#0a0a0a] font-sans pb-16 md:pb-0 xl:pb-0 xl:grid xl:grid-cols-[232px_minmax(0,1fr)]">

      {/* ======================================================== */}
      {/* 0a. SIDEBAR (≥1280) — numbered rows, active row inverted */}
      {/* ======================================================== */}
      <aside aria-label="Primary" className="hidden xl:flex xl:flex-col xl:sticky xl:top-0 xl:h-screen bg-white border-r border-[#e3e3e3]">
        <div className="px-5 py-[18px] border-b border-[#e3e3e3]">
          <button onClick={() => setActiveTab('marketplace')} className="cursor-pointer text-left hover:opacity-70 transition-opacity" title="CuasarX home">
            <CuasarLogo size="sm" showSubtitle={true} />
          </button>
        </div>
        <nav aria-label="Sections" className="flex-1 overflow-y-auto">
          {navItems.map((item, i) => (
            <button
              key={item.key}
              onClick={item.go}
              aria-current={item.active ? 'page' : undefined}
              className={cn(
                "w-full grid grid-cols-[36px_minmax(0,1fr)] items-center px-5 py-[13px] text-left text-[13.5px] border-b border-[#e3e3e3] transition-colors cursor-pointer",
                item.active ? "bg-[#0a0a0a] text-white" : "text-[#0a0a0a] hover:bg-[#f4f4f4]"
              )}
            >
              <span className={cn("font-mono text-[11px]", item.active ? "text-[#ff8a6b]" : "text-[#616161]")}>{String(i + 1).padStart(2, '0')}</span>
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="border-t border-[#e3e3e3]">
          {/* pb keeps the fixed feedback button (bottom-left) off the cart and sign-out cells */}
          <div className="pb-[60px]">
          <div className="relative">
            <button
              onClick={() => setPersonaMenuOpen(v => !v)}
              aria-expanded={personaMenuOpen}
              aria-haspopup="menu"
              className="w-full flex items-center gap-3 px-5 py-4 text-left cursor-pointer hover:bg-[#f4f4f4] transition-colors"
            >
              <span className="w-9 h-9 flex-shrink-0"><HumanAvatar name={activeUser.name} size={36} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-tight truncate">{activeUser.name}</span>
                <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[#616161] truncate mt-0.5">{activeUser.lifestylePersona}</span>
              </span>
              <ChevronDown className={cn("w-4 h-4 text-[#616161] transition-transform flex-shrink-0", personaMenuOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {personaMenuOpen && personaMenu('absolute bottom-full left-0 right-0 mb-1.5 z-50')}
          </div>
          <div className="grid grid-cols-2 border-t border-[#e3e3e3]">
            <button
              onClick={() => setCartOpen(true)}
              title="View Cart"
              className="flex items-center justify-between gap-2 px-5 h-12 bg-[#0a0a0a] text-white hover:bg-[#e2452a] text-xs font-semibold cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2"><ShoppingCart className="w-4 h-4" aria-hidden="true" />Cart</span>
              <span className="font-mono font-medium">{totalCartCount}</span>
            </button>
            <button
              onClick={() => signOut()}
              disabled={!authUser}
              className="h-12 px-5 border-l border-[#e3e3e3] text-left text-xs font-semibold cursor-pointer hover:bg-[#f4f4f4] transition-colors disabled:cursor-default disabled:text-[#9a9a9a] disabled:hover:bg-transparent"
            >
              Sign out
            </button>
          </div>
          </div>
        </div>
      </aside>

      {/* Content column: everything to the right of the sidebar */}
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
                  className="h-8 min-w-[44px] px-0 inline-flex items-center justify-center font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#0a0a0a] hover:text-[#e2452a] hover:bg-[#f4f4f4] cursor-pointer transition-colors"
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
            className="flex items-center gap-2 px-3 h-9 bg-[#0a0a0a] text-white hover:bg-[#e2452a] cursor-pointer transition-colors flex-shrink-0"
            title="View Cart"
            aria-label={`View cart: ${totalCartCount} items`}
          >
            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
            <span className="text-xs font-semibold">{totalCartCount}</span>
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

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setEmergencyModalOpen(true)}
              className="h-8 px-2.5 border border-[#e2452a] text-[#c9371d] hover:bg-[#fdf3f0] text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              <span>Safety Guide</span>
            </button>

            <button
              onClick={() => setChatOpen(!chatOpen)}
              className="h-8 px-2.5 border border-[#0a0a0a] text-[#0a0a0a] hover:bg-[#0a0a0a] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <MessageSquare className="w-3 h-3" aria-hidden="true" />
              <span>CuasarX AI</span>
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

                <div className="p-5">
                  <button
                    onClick={() => { setMobileMenuOpen(false); openVideoVisit('patient', activeUser); }}
                    className="w-full h-10 bg-[#0a0a0a] hover:bg-[#e2452a] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" aria-hidden="true" /> Start Video Visit
                  </button>
                </div>

                <p className="k px-5 pb-2">Switch persona</p>
                <div className="border-t border-[#e3e3e3]">
                  {SYNTHETIC_USERS.map(u => (
                    <button
                      key={u.id}
                      onClick={() => { setActiveUser(u); setMobileMenuOpen(false); }}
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
        {activeTab === 'marketplace' && (
          <Marketplace 
            user={activeUser} 
            initialDepartment={marketplaceDepartment}
            onAddToCart={handleAddProductsToCart}
            onOpenCart={() => setCartOpen(true)}
            onBuyNow={(prod) => {
              handleAddProductsToCart([prod]);
              setCartOpen(true);
            }}
          />
        )}
        {activeTab === 'supplements' && (
          <div className="space-y-8 pb-8">
            <KeelPacks user={activeUser} onAddToCart={handleAddProductsToCart} />
            <SupplementManager user={activeUser} onAddToCart={handleAddProductsToCart} />
            <section aria-labelledby="regimen-autodelivery" className="space-y-2">
              <h2 id="regimen-autodelivery" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                <Repeat className="w-4 h-4 text-stone-400" aria-hidden="true" />
                Auto-deliveries &amp; buy more
              </h2>
              <p className="text-xs text-stone-400">
                Bottles running low ship automatically so your daily dose never has a gap — pause or change cadence any time.
              </p>
              <SubscriptionsPanel user={activeUser} onAddToCart={handleAddProductsToCart} products={activeUser.inventory} />
            </section>
          </div>
        )}
        {activeTab === 'trends' && (
          <BiomarkerTrends
            user={activeUser}
            onAddToCart={handleAddProductsToCart}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'research' && <PerformanceResearch />}
        {activeTab === 'command' && (
          <CommandCenter
            userName={activeUser.name}
            onNavigate={(t) => setActiveTab(t)}
            onAddToCart={handleAddProductsToCart}
          />
        )}
        {activeTab === 'profile' && (
          <div className="space-y-10 pb-8">
            {/* Reorder nudge — the regimen math surfaced at login */}
            {(() => {
              const low = (activeUser.inventory || [])
                .filter((p) => typeof p.daysRemaining === 'number' && p.daysRemaining <= 7)
                .sort((a, b) => (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0));
              if (low.length === 0) return null;
              return (
                <button
                  onClick={() => setActiveTab('cart')}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 hover:bg-amber-500/15 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-amber-700">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    {low[0].daysRemaining === 0
                      ? low[0].name + ' runs out today'
                      : low[0].name + ' runs out in ' + low[0].daysRemaining + ' days'}
                    {low.length > 1 && <span className="text-amber-700/70 font-normal">+{low.length - 1} more running low</span>}
                  </span>
                  <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1 flex-shrink-0">
                    Review cart <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </button>
              );
            })()}
            {/* PROFILE 1-4: personal info, device connections, readiness vitals,
               blood panels & medical records — all sub-tabs inside UserProfileTab */}
            <UserProfileTab
              user={activeUser}
              onUpdateUser={handleUpdateUserData}
              onAddToCart={handleAddProductsToCart}
              onNavigateToMarketplace={() => {
                setActiveTab('marketplace');
                setMarketplaceDepartment('diagnostics');
              }}
            />

            {/* PROFILE 5: longitudinal readiness & blood panel telemetry */}
            <section aria-labelledby="profile-labs" className="space-y-2">
              <h2 id="profile-labs" className="text-lg font-bold text-[#0a0a0a] font-serif-title flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-stone-400" aria-hidden="true" />
                Readiness &amp; blood panels over time
              </h2>
              <p className="text-xs text-stone-400 max-w-2xl">
                How your numbers move between draws and devices — the trend matters more than any single reading.
              </p>
              <BiomarkerTrends
                user={activeUser}
                onAddToCart={handleAddProductsToCart}
                onNavigateToTab={(tab) => setActiveTab(tab)}
              />
            </section>

            {/* PROFILE 6: recommendations tuned to the two lifestyle tracks */}
            <section aria-labelledby="profile-lifestyle" className="space-y-3">
              <h2 id="profile-lifestyle" className="text-lg font-bold text-[#0a0a0a] font-serif-title flex items-center gap-2">
                <Compass className="w-4 h-4 text-stone-400" aria-hidden="true" />
                Recommendations for your life
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[#e3e3e3] bg-white p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                    <Dumbbell className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Athletic performance track
                  </h3>
                  <p className="text-[11px] text-stone-400 leading-relaxed">
                    Train on high-readiness days, protect sleep before hard sessions, keep protein
                    and creatine steady, and re-test VO2 max and body composition each quarter.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setActiveTab('supplements')}
                      className="px-3 py-1.5 bg-[#0a0a0a] text-white rounded-lg text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      Open my regimen
                    </button>
                    <button
                      onClick={() => { setActiveTab('marketplace'); setMarketplaceDepartment('all'); }}
                      className="px-3 py-1.5 bg-white border border-[#e3e3e3] text-[#0a0a0a] rounded-lg text-[11px] font-semibold hover:bg-[#f4f4f4] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      Performance stack
                    </button>
                  </div>
                </div>
                <div className="rounded-xl border border-[#e3e3e3] bg-white p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Busy-professional stress track
                  </h3>
                  <p className="text-[11px] text-stone-400 leading-relaxed">
                    For long work weeks and family load: anchor wake time, evening wind-down,
                    magnesium at night, HRV as your stress early-warning, and travel-day protocols.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setActiveTab('research')}
                      className="px-3 py-1.5 bg-[#0a0a0a] text-white rounded-lg text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      Stress &amp; sleep research
                    </button>
                    <button
                      onClick={() => { setActiveTab('marketplace'); setMarketplaceDepartment('all'); }}
                      className="px-3 py-1.5 bg-white border border-[#e3e3e3] text-[#0a0a0a] rounded-lg text-[11px] font-semibold hover:bg-[#f4f4f4] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      Recovery stack
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'cart' && (
          <CartPage
            user={activeUser}
            cartItems={cartItems}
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
            onStartVideoVisit={() => openVideoVisit('patient', activeUser)}
          />
        )}
        {activeTab === 'admin' && (
          <AdminPatientMonitor
            currentUser={activeUser}
            onStartVisit={(patient) => openVideoVisit('clinician', patient)}
            onNavigateToConsent={() => setActiveTab('consent')}
          />
        )}
        {activeTab === 'operator' && <InsightsDashboard />}
      </main>
      </div>

      {/* ======================================================== */}
      {/* 5. SLIDE-OVER CART DRAWER                                */}
      {/* ======================================================== */}
      <CartDrawer 
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cartItems={cartItems}
        onUpdateQuantity={handleUpdateCartQuantity}
        onToggleSubscription={handleToggleCartSubscription}
        onRemoveItem={handleRemoveCartItem}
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
            <Mic className={cn('w-3.5 h-3.5', coachNudge ? 'text-white' : 'text-white/70')} aria-hidden="true" />
            <span>{coachNudge ? 'Quasar Keel has a suggestion — chat now' : 'CuasarX AI'}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ======================================================== */}
      {/* 7. PHI CHAT ASSISTANT SIDEBAR                           */}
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
            aria-label="CuasarX AI assistant"
            className="fixed right-0 top-0 bottom-0 w-full sm:w-96 md:w-[420px] bg-white z-50 border-l border-[#0a0a0a] overflow-hidden"
          >
            <PhiChat 
              user={activeUser} 
              incomingEvaluation={incomingEvaluation}
              onClose={() => setChatOpen(false)} 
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
        <TelemedicineVisit
          mode={videoVisit.mode}
          patient={videoVisit.patient}
          onClose={() => setVideoVisit(null)}
        />
      )}

      {/* ======================================================== */}
      {/* 11. FIRST-RUN PRIVACY & CONSENT GATE                      */}
      {/* ======================================================== */}
      <FirstRunConsent />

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
                  className="flex flex-col items-center justify-center -mt-4 w-10 h-10 bg-[#0a0a0a] text-white active:scale-95 transition-transform cursor-pointer flex-shrink-0"
                  title="Wellness Assistant"
                  aria-label="Wellness Assistant"
                >
                  <Mic className="w-4 h-4" aria-hidden="true" />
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
