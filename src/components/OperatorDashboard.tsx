import React from 'react';
import { HumanAvatar } from './HumanAvatar';
import { UserProfile } from '../types';
import { SYNTHETIC_USERS } from '../data';
import { isSupabaseConfigured } from '../lib/supabase';
import { 
  Shield, 
  AlertOctagon, 
  CheckCircle2, 
  FileText, 
  Database, 
  Activity, 
  Lock, 
  Server, 
  ExternalLink,
  Key,
  Globe,
  Radio,
  Cpu,
  Layers
} from 'lucide-react';

export function OperatorDashboard({ activeUser }: { activeUser: UserProfile }) {
  const isAiConfigured = Boolean(import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.GEMINI_API_KEY);
  const isStripeConfigured = Boolean(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Shield className="w-5 h-5 text-[#0a0a0a]" />
            <h2 className="text-xl font-bold text-[#0a0a0a]">Operator Governance &amp; Infrastructure Telemetry</h2>
          </div>
          <p className="text-stone-400 text-xs">
            Monitor clinical safety rules, database telemetry, API integrations, and synthetic cohort health.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 bg-emerald-500/10 text-emerald-700 rounded-full border border-emerald-500/25">
          <CheckCircle2 className="w-4 h-4 text-stone-400" />
          <span>System Active &amp; Operational</span>
        </div>
      </div>

      {/* Production Infrastructure & Integrations Status */}
      <div className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
            <Server className="w-4 h-4 text-amber-700" /> Infrastructure &amp; API Integration Telemetry
          </h3>
          <span className="text-[11px] text-stone-400 font-medium">Vercel Edge Ready</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Supabase Card */}
          <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-amber-700" /> Database (Supabase)
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${isSupabaseConfigured ? 'bg-[#f4f4f4] text-emerald-700' : 'bg-white text-amber-700'}`}>
                {isSupabaseConfigured ? 'LIVE CONNECTED' : 'MOCK / DEMO MODE'}
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              {isSupabaseConfigured ? 'PostgreSQL database connected with RLS.' : 'Running with local state fallback. Add VITE_SUPABASE_URL to connect.'}
            </p>
            <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[10px] font-mono text-stone-500">
              <span>SQL Schema: ready</span>
              <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-[#0a0a0a] font-semibold underline flex items-center gap-0.5">
                Setup <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>

          {/* AI Clinical Model Card */}
          <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-stone-400" /> Wellness Assistant AI
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${isAiConfigured ? 'bg-[#f4f4f4] text-emerald-700' : 'bg-white text-amber-700'}`}>
                {isAiConfigured ? 'LIVE API KEY' : 'SIMULATED AI'}
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              {isAiConfigured ? 'Direct LLM connection active for HPI analysis.' : 'Built-in clinical reasoning simulation active for voice HPI.'}
            </p>
            <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[10px] font-mono text-stone-500">
              <span>Key: GEMINI_API_KEY</span>
              <a href="https://aistudio.google.com" target="_blank" rel="noreferrer" className="text-[#0a0a0a] font-semibold underline flex items-center gap-0.5">
                Get Key <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>

          {/* Wearables Card */}
          <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-stone-400" /> Wearable Telemetry
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white text-amber-700">
                TERRA / VITAL READY
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              Hooks ready for Whoop, Oura, Garmin &amp; Dexcom CGM streams.
            </p>
            <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[10px] font-mono text-stone-500">
              <span>Env: TERRA_DEV_ID</span>
              <a href="https://tryterra.co" target="_blank" rel="noreferrer" className="text-[#0a0a0a] font-semibold underline flex items-center gap-0.5">
                Terra API <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>

          {/* Stripe Card */}
          <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#0a0a0a]" /> Refill Checkout &amp; Subscriptions
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${isStripeConfigured ? 'bg-[#f4f4f4] text-emerald-700' : 'bg-white text-amber-700'}`}>
                {isStripeConfigured ? 'STRIPE LIVE' : '1-CLICK DEMO'}
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              {isStripeConfigured ? 'Stripe payment gateway active.' : 'Simulated 1-click checkout & coupon engine enabled.'}
            </p>
            <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[10px] font-mono text-stone-500">
              <span>Env: VITE_STRIPE_KEY</span>
              <a href="https://dashboard.stripe.com" target="_blank" rel="noreferrer" className="text-[#0a0a0a] font-semibold underline flex items-center gap-0.5">
                Stripe <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Synthetic Profiles Health Monitor */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-[#0a0a0a]">Synthetic User Cohort Data Integrity</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SYNTHETIC_USERS.map((user) => (
            <div key={user.id} className="bg-white p-5 rounded-2xl border border-[#e3e3e3] shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <HumanAvatar src={user.avatar} name={user.name} size={40} className="w-10 h-10 rounded-full" />
                <div>
                  <h4 className="font-bold text-[#0a0a0a] text-xs">{user.name}</h4>
                  <p className="text-[11px] text-stone-400">{user.role}</p>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-stone-400">
                  <span>Data Completeness:</span>
                  <span className="font-bold text-[#0a0a0a]">{user.dataCompleteness}%</span>
                </div>
                <div className="h-1.5 w-full bg-white rounded-full overflow-hidden">
                  <div className="h-full bg-[#0a0a0a] rounded-full" style={{ width: `${user.dataCompleteness}%` }} />
                </div>
              </div>

              <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[11px] text-stone-400">
                <span>Readiness Status:</span>
                <span className="font-bold text-[#0a0a0a] uppercase">{user.readiness.status} ({user.readiness.score})</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Clinical Escalation Queue & Safety Block Log */}
      <div className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <AlertOctagon className="w-4 h-4 text-red-600" /> Clinical Escalation Queue &amp; Safety Audit Log
        </h3>

        <div className="space-y-3">
          <div className="p-4 bg-red-500/10 rounded-xl border border-red-500/25 text-xs text-red-600 space-y-1">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5"><Lock className="w-4 h-4 text-red-600" /> Safety Block Triggered: BPC-157 Direct Dosing Request</span>
              <span className="text-red-600">14:22:05 Today</span>
            </div>
            <p className="text-stone-400">User Alex Rivera inquired about oral BPC-157 dosing schedule. Phi enforced Safety Rule #6: Individualized peptide instructions blocked. Clinical review ticket generated.</p>
          </div>

          <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] text-xs text-[#0a0a0a] space-y-1">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-stone-400" /> Automated Periodization Adjustment</span>
              <span className="text-stone-500">07:00:00 Today</span>
            </div>
            <p className="text-stone-400">Phi adjusted David Kim's workout from Heavy Resistance to Mobility &amp; Parasympathetic Reset due to sleep deficit (&lt;4.5h) and travel stress.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
