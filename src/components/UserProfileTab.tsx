import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserProfile, Product } from '../types';
import { IntakeOnboarding } from './IntakeOnboarding';
import { IntegrationCenter } from './IntegrationCenter';
import { OrganSystemModeling } from './OrganSystemModeling';
import { HumanAvatar } from './HumanAvatar';
import { OrdersAndGoals } from './OrdersAndGoals';
import { SubscriptionsPanel } from './SubscriptionsPanel';
import { planFor } from '../lib/plan';
import { readingsLine, type MemberReadings } from '../lib/keel';
import { CalendarPanel } from './CalendarPanel';
import { 
  User, 
  Sparkles, 
  Database, 
  Activity, 
  ShieldCheck, 
  Heart, 
  Dna, 
  Award, 
  FileText, 
  CheckCircle2, 
  ChevronRight, 
  Clock, 
  AlertCircle,
  Brain,
  Zap,
  Gauge,
  Layers,
  Download,
  Compass
} from 'lucide-react';
import { cn } from '../lib/utils';

interface UserProfileTabProps {
  user: UserProfile;
  /** a signed-in member's newest device readings; null when none are on file (absent in the fictional demo) */
  readings?: MemberReadings | null;
  onChat: () => void;
  onRegimen: () => void;
  onUpdateUser: (updatedFields: Partial<UserProfile>) => void;
  onAddToCart?: (products: Product[]) => void;
  onNavigateToMarketplace?: () => void;
}

type ProfileSubTab = 'aosm' | 'intake' | 'integrations' | 'diagnostic_summary';

export function UserProfileTab({ user, readings = null, onChat, onRegimen, onUpdateUser, onAddToCart, onNavigateToMarketplace }: UserProfileTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<ProfileSubTab>('integrations');

  const plan = planFor(user);
  const completeness = Math.round(100 * [user.goals?.length, user.baselineDiagnostics?.bloodwork?.apoB != null, user.baselineDiagnostics?.sportsProfile?.primaryDiscipline, user.baselineDiagnostics?.medicalHistory?.medicationsPeptides?.some(Boolean), user.baselineDiagnostics?.medicalHistory?.allergies?.some(Boolean)].filter(Boolean).length / 5);
  return (
    <div className="space-y-6">
      {/* Executive User Header Banner */}
      <motion.div 
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="bg-white text-[#0a0a0a] p-6 sm:p-7 rounded-2xl border border-[#e3e3e3] space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="relative">
              <HumanAvatar
                src={user.avatar} name={user.name}
                size={72}
                className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl bg-white border border-[#e3e3e3] p-1"
              />

            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="badge-clinical">
                  {user.demo ? 'Fictional demo' : 'Member'}
                </span>
                <span className="badge-neutral">
                  {user.demo ? user.lifestylePersona : user.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'Member profile'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#0a0a0a] flex items-center gap-2 font-serif-title">
                {user.name}
              </h2>
              <p className="text-xs text-stone-400 mt-0.5">
                {user.demo
                  ? [user.role, user.age + ' yrs', user.gender].join(' • ')
                  : [user.baselineDiagnostics?.demographics?.age ? `${user.baselineDiagnostics.demographics.age} yrs` : null, user.baselineDiagnostics?.sportsProfile?.weeklyHours ? `${user.baselineDiagnostics.sportsProfile.weeklyHours} h training / week` : null].filter(Boolean).join(' • ') || 'Add your details by chat or in Intake'}
              </p>
            </div>
          </div>

          {/* Data Completeness Gauge */}
          <div className="bg-white p-3.5 rounded-xl border border-[#e3e3e3] min-w-[200px]">
            <div className="flex items-center justify-between text-xs font-semibold mb-1">
              <span className="text-stone-400 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-stone-400" /> Intake Completeness
              </span>
              <span className="text-[#0a0a0a] font-bold">{completeness}%</span>
            </div>
            <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
              <div 
                className="h-full bg-[#0a0a0a] rounded-full transition-all duration-500"
                style={{ width: `${completeness}%` }}
              />
            </div>
            <p className="text-[10px] text-stone-500 mt-1.5">
              {completeness === 100 ? 'Five intake areas on file' : 'Goals, sport, ApoB, medications and allergies'}
            </p>
          </div>
        </div>

        {/* Quick Vitals Summary Row */}
        {plan.readings && <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#e3e3e3] text-xs">
          {[
            { label: 'Readiness Score', value: `${user.readiness.score} / 100`, badge: user.readiness.status },
            { label: 'Current HRV', value: `${user.metrics.hrv.current} ms`, badge: 'Resting' },
            { label: 'Resting Heart Rate', value: `${user.metrics.rhr.current} bpm`, badge: 'Circadian' },
            { label: 'Active Flags', value: `${user.flags.length} items`, badge: 'Monitored' },
          ].map((vital) => (
            <div 
              key={vital.label}
              className="bg-white p-3 rounded-xl border border-[#e3e3e3]"
            >
              <span className="text-stone-500 text-[10px] uppercase font-semibold block">{vital.label}</span>
              <div className="flex flex-wrap items-baseline justify-between mt-0.5">
                <span className="text-base font-bold text-[#0a0a0a]">{vital.value}</span>
                <span className="text-[10px] text-stone-400 bg-white px-1.5 py-0.5 rounded border border-[#e3e3e3]">{vital.badge}</span>
              </div>
            </div>
          ))}
        </div>}
        <section id="keel-daily-plan" className="scroll-mt-24 rounded-xl bg-[#122f29] text-white p-5 space-y-3" aria-label="Daily plan">
          <p className="text-xs tracking-widest uppercase text-emerald-200">Today · {user.demo ? 'Sample plan' : 'Your calendar'}</p>
          <h3 className="text-xl font-semibold">{plan.focus}</h3>
          <p className="text-sm">{plan.advice}</p>
          {/* A member is never offered a "sample" to preview: their readings are their own, or honestly absent. */}
          <p className="text-xs text-emerald-100">{user.demo ? (plan.readings || 'No wearable sample selected')
            : readings ? readingsLine(readings)
            : 'No device readings on file yet. Connect WHOOP, or import a wearable file, under Devices & reports.'}</p>
          {plan.labSummary && <p className="text-xs">{plan.labSummary}</p>}
          {user.geneticsNote && <p className="text-xs">{user.geneticsNote}</p>}
          <div className="grid gap-2 sm:grid-cols-3">{plan.slotSummary.map(line =>
            <p key={line} className="bg-white/10 p-3 rounded-lg text-sm">{line}</p>)}</div>
          {plan.question && <p className="text-sm">{plan.question} You can skip this.</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={onChat} className="min-h-11 bg-white text-[#122f29] rounded-lg px-4 font-semibold text-sm">Ask Keel</button>
            <button onClick={onRegimen} className="min-h-11 border border-white/60 rounded-lg px-4 text-sm">Review my packs</button>
            <button onClick={() => { setActiveSubTab('integrations'); document.getElementById('profile-tools')?.scrollIntoView(); }} className="min-h-11 text-sm underline px-3">Devices &amp; reports</button>
          </div>
        </section>
      </motion.div>

      {/* Orders, reorder & goals — real data from the signed-in account */}
      <OrdersAndGoals user={user} onUpdateUser={onUpdateUser} onAddToCart={onAddToCart ?? (() => {})} />

      {/* Visual calendar — dynamic dates, add tasks, synced to briefing & voice */}
      <div id="keel-calendar" className="scroll-mt-24" />
      <CalendarPanel events={user.calendar ?? []} onChange={calendar => onUpdateUser({ calendar })} />

      {/* Retention commerce: manage auto-deliveries */}
      <SubscriptionsPanel onChange={subscriptions => onUpdateUser({ subscriptions })} user={user} onAddToCart={onAddToCart ?? (() => {})} products={user.inventory} />

      <div id="profile-tools" className="scroll-mt-24" />
      <div className="flex flex-wrap gap-1.5 p-1 bg-white rounded-xl border border-[#e3e3e3]">
        <button
          onClick={() => setActiveSubTab('aosm')}
          className={cn(
            "flex-1 min-w-[180px] px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeSubTab === 'aosm'
              ? "bg-[#0a0a0a] text-white"
              : "text-stone-400 hover:text-[#0a0a0a] hover:bg-[#f4f4f4]"
          )}
        >
          <Dna className="w-3.5 h-3.5" />
          <span>Organ model example</span>
        </button>

        <button
          onClick={() => setActiveSubTab('intake')}
          className={cn(
            "flex-1 min-w-[150px] px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeSubTab === 'intake'
              ? "bg-[#0a0a0a] text-white"
              : "text-stone-400 hover:text-[#0a0a0a] hover:bg-[#f4f4f4]"
          )}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Health Intake Harvester</span>
        </button>

        <button
          onClick={() => setActiveSubTab('integrations')}
          className={cn(
            "flex-1 min-w-[150px] px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeSubTab === 'integrations'
              ? "bg-[#0a0a0a] text-white"
              : "text-stone-400 hover:text-[#0a0a0a] hover:bg-[#f4f4f4]"
          )}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Connections &amp; Wearables</span>
        </button>

        <button
          onClick={() => setActiveSubTab('diagnostic_summary')}
          className={cn(
            "flex-1 min-w-[150px] px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
            activeSubTab === 'diagnostic_summary'
              ? "bg-[#0a0a0a] text-white"
              : "text-stone-400 hover:text-[#0a0a0a] hover:bg-[#f4f4f4]"
          )}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Saved intake</span>
        </button>
      </div>

      <AnimatePresence mode="wait">
        {/* SUB-TAB 0: AOSM 9-ORGAN SYSTEM MODELING & 90-DAY LONGEVITY ROADMAP */}
        {activeSubTab === 'aosm' && (
          <motion.div
            key="subtab-aosm"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          >
            <p className="p-4 bg-amber-50 text-sm">Illustrative model with invented data. Excluded from your plan and coach.</p>
            {user.demo && user.baselineDiagnostics && <OrganSystemModeling
              user={user} 
              onNavigateToMarketplace={onNavigateToMarketplace}
            />}
          </motion.div>
        )}

        {/* SUB-TAB 1: COMPREHENSIVE INTAKE ONBOARDING */}
        {activeSubTab === 'intake' && (
          <motion.div
            key="subtab-intake"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="space-y-4"
          >
            <div className="bg-emerald-900/10 border border-orange-500/30 p-4 rounded-2xl text-xs text-emerald-950 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-stone-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block text-[#0a0a0a]">Multimodal Intake &amp; Bio-Data Harvester</span>
                <p className="text-stone-400 mt-0.5">
                  Fill out or refine your comprehensive athletic, cardiovascular, metabolic, and psychological diagnostic facts below. Use the form to confirm the values you want saved.
                </p>
              </div>
            </div>
            <IntakeOnboarding user={user} onComplete={onUpdateUser} />
          </motion.div>
        )}

        {/* SUB-TAB 2: INTEGRATION CENTER */}
        {activeSubTab === 'integrations' && (
          <motion.div
            key="subtab-integrations"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="space-y-4"
          >
            <div className="bg-orange-300/10 border border-orange-500/30 p-4 rounded-2xl text-xs  flex items-start gap-3">
              <Database className="w-5 h-5 text-stone-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block text-[#0a0a0a]">Connections</span>
                <p className="text-stone-400 mt-0.5">
                  Calendar files and wearable exports are read on this device. Direct links to Google, Apple, Microsoft, WHOOP and Oura are not configured.
                </p>
              </div>
            </div>
            <IntegrationCenter user={user} onChange={onUpdateUser} />
          </motion.div>
        )}

        {/* SUB-TAB 3: CLINICAL & MEDICAL DIAGNOSTIC SUMMARY */}
        {activeSubTab === 'diagnostic_summary' && (
          <motion.div
            key="subtab-diagnostic"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="space-y-6"
          >
            {/* DEXA & Blood Panel Summary Cards with staggered slide-up metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* DEXA Body Comp */}
              <motion.div 
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.05 }}
                className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-emerald-500/10 text-emerald-700 rounded-xl">
                      <Activity className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 text-sm">DEXA Body Composition Baseline</h3>
                      <p className="text-[11px] text-slate-500">Scan date: July 2026</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-emerald-50 text-orange-500 font-extrabold text-[10px] rounded-lg border border-emerald-200">
                    Verified Scan
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Body Fat %', value: `${user.baselineDiagnostics?.dexa?.bodyFatPercent ?? '—'}%`, sub: 'Intake', subColor: 'text-orange-400' },
                    { label: 'Lean Mass', value: `${user.baselineDiagnostics?.dexa?.leanMassKg ?? '—'} kg`, sub: 'Intake', subColor: 'text-slate-500' },
                    { label: 'Visceral Fat', value: `${user.baselineDiagnostics?.dexa?.visceralFatGrams ?? '—'} g`, sub: 'Intake', subColor: 'text-orange-400' },
                    { label: 'Bone Density (Z-Score)', value: `+${user.baselineDiagnostics?.dexa?.boneDensityZScore ?? '—'}`, sub: 'Intake', subColor: 'text-orange-400' },
                  ].map((m, mIdx) => (
                    <motion.div 
                      key={m.label}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.1 + mIdx * 0.05 }}
                      className="bg-slate-50 p-3 rounded-2xl border border-slate-100"
                    >
                      <span className="text-slate-500 text-[10px] font-bold block">{m.label}</span>
                      <span className="text-lg font-black text-slate-900">{m.value}</span>
                      <span className={cn("text-[10px] font-bold block mt-0.5", m.subColor)}>{m.sub}</span>
                    </motion.div>
                  ))}
                </div>
              </motion.div>

              {/* Bloodwork Biomarkers */}
              <motion.div 
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.1 }}
                className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-rose-50 text-rose-700 rounded-xl">
                      <Heart className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 text-sm">Bloodwork &amp; Metabolic Panel</h3>
                      <p className="text-[11px] text-slate-500">Quest Diagnostics (18 Biomarkers)</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-orange-500/10 text-indigo-700 font-extrabold text-[10px] rounded-lg border border-orange-500/25">
                    Q2 Panel
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'ApoB (Cardiovascular)', value: `${user.baselineDiagnostics?.bloodwork?.apoB ?? '—'} mg/dL`, sub: 'Intake', subColor: 'text-orange-400' },
                    { label: 'hs-CRP (Inflammation)', value: `${user.baselineDiagnostics?.bloodwork?.hsCRP ?? '—'} mg/L`, sub: 'Intake', subColor: 'text-orange-400' },
                    { label: 'Fasting Glucose / HbA1c', value: `${user.baselineDiagnostics?.bloodwork?.fastingGlucose ?? '—'} / ${user.baselineDiagnostics?.bloodwork?.hba1c ?? '—'}%`, sub: 'Intake', subColor: 'text-cyan-600' },
                    { label: 'Free Testosterone', value: `${user.baselineDiagnostics?.bloodwork?.testosteroneFree ?? '—'} pg/mL`, sub: 'Intake', subColor: 'text-orange-400' },
                  ].map((m, mIdx) => (
                    <motion.div 
                      key={m.label}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.15 + mIdx * 0.05 }}
                      className="bg-slate-50 p-3 rounded-2xl border border-slate-100"
                    >
                      <span className="text-slate-500 text-[10px] font-bold block">{m.label}</span>
                      <span className="text-lg font-black text-slate-900">{m.value}</span>
                      <span className={cn("text-[10px] font-bold block mt-0.5", m.subColor)}>{m.sub}</span>
                    </motion.div>
                  ))}
                </div>
              </motion.div>

            </div>

            {/* Medical History & Active Medications */}
            <motion.div 
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.2 }}
              className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4"
            >
              <h3 className="font-extrabold text-[#0a0a0a] text-sm flex items-center gap-2">
                <Dna className="w-4 h-4 text-stone-400" />
                Medical History &amp; Active Biohacking Regimen
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <motion.div 
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.25 }}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-100"
                >
                  <span className="font-extrabold text-slate-800 block mb-2">Medications &amp; Peptides</span>
                  <ul className="space-y-1.5 text-slate-600">
                    {(user.baselineDiagnostics?.medicalHistory?.medicationsPeptides ?? ['Not provided']).map((m, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>

                <motion.div 
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.3 }}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-100"
                >
                  <span className="font-extrabold text-slate-800 block mb-2">Sports &amp; Endurance Focus</span>
                  <p className="text-slate-600 leading-relaxed mb-2">
                    <strong>Discipline:</strong> {user.baselineDiagnostics?.sportsProfile?.primaryDiscipline ?? '—'}
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    <strong>Weekly Zone 2:</strong> {user.baselineDiagnostics?.sportsProfile?.zone2WeeklyHours ?? '—'} hours
                  </p>
                </motion.div>

                <motion.div 
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.35 }}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-100"
                >
                  <span className="font-extrabold text-slate-800 block mb-2">Psychological &amp; Stress Metrics</span>
                  <div className="space-y-1.5 text-slate-600">
                    <p><strong>Stress Score:</strong> {user.baselineDiagnostics?.psychologicalProfile?.perceivedStressScore ?? '—'}/10</p>
                    <p><strong>Burnout Risk:</strong> <span className="text-orange-500 font-bold">{user.baselineDiagnostics?.psychologicalProfile?.burnoutIndex ?? '—'}</span></p>
                    <p><strong>Cognitive Fatigue:</strong> {user.baselineDiagnostics?.psychologicalProfile?.cognitiveFatigueScore ?? '—'}/10</p>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
