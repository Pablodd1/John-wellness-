import React, { useState } from 'react';
import { HumanAvatar } from './HumanAvatar';
import { SYNTHETIC_USERS } from '../data';
import { UserProfile } from '../types';
import { useConsent, PRIVACY_POLICY_VERSION } from '../lib/consent';
import { format } from 'date-fns';
import {
  ShieldCheck,
  Users,
  Search,
  Filter,
  Activity,
  Heart,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Clock,
  FileText,
  Send,
  Pill,
  Zap,
  ChevronRight,
  Sparkles,
  Stethoscope,
  Bell,
  Maximize2,
  Calendar,
  Video,
  X
} from 'lucide-react';
import { cn } from '../lib/utils';

export function AdminPatientMonitor({
  currentUser,
  onStartVisit,
  onNavigateToConsent,
}: {
  currentUser: UserProfile;
  onStartVisit?: (patient: UserProfile) => void;
  onNavigateToConsent?: () => void;
}) {
  // Admin credential gate — only the practice admin reviews all patients here.
  // MVP shared passcode; replace with a Supabase role check when roles ship.
  const ADMIN_PASSCODE = 'KEEL-ADMIN-911';
  const [adminOk, setAdminOk] = useState(() => {
    try { return sessionStorage.getItem('cx_admin_gate') === '1'; } catch { return false; }
  });
  const [passcode, setPasscode] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const { state, isGranted } = useConsent();
  const [patients, setPatients] = useState<UserProfile[]>(SYNTHETIC_USERS);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(SYNTHETIC_USERS[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRisk, setFilterRisk] = useState<'all' | 'flagged' | 'optimal'>('all');
  const [clinicalNoteInput, setClinicalNoteInput] = useState('');
  const [sentNoteSuccess, setSentNoteSuccess] = useState(false);

  if (!adminOk) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-2xl border border-[#e3e3e3] bg-white p-6 space-y-3">
          <h2 className="text-base font-bold text-[#0a0a0a]">Physician Portal — admin access</h2>
          <p className="text-xs text-stone-400">
            This portal shows every patient record for clinical review and telehealth
            visits. Enter the practice admin passcode to continue.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (passcode.trim() === ADMIN_PASSCODE) {
                try { sessionStorage.setItem('cx_admin_gate', '1'); } catch { /* noop */ }
                setAdminOk(true);
              } else {
                setGateError('Incorrect passcode.');
              }
            }}
            className="space-y-2"
          >
            <label htmlFor="admin-passcode" className="block text-[11px] font-bold text-[#0a0a0a]">Admin passcode</label>
            <input
              id="admin-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              autoFocus
              className="w-full px-3 py-2 rounded-lg text-xs bg-white border border-[#e3e3e3] focus:outline-none focus:ring-2 focus:ring-orange-500 text-[#0a0a0a]"
            />
            {gateError && (
              <p role="alert" className="text-[11px] text-red-600 font-bold">{gateError}</p>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg font-semibold text-xs btn-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              Unlock portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  const selectedPatient = patients.find(p => p.id === selectedPatientId) || patients[0];

  // Filter patients list
  const filteredPatients = patients.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          p.role.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (filterRisk === 'flagged') return p.flags && p.flags.length > 0;
    if (filterRisk === 'optimal') return p.readiness.status === 'optimal';
    return true;
  });

  const handleSendClinicalDirective = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clinicalNoteInput.trim()) return;

    // Simulate appending a clinical directive flag
    setPatients(prev => prev.map(p => {
      if (p.id === selectedPatient.id) {
        return {
          ...p,
          flags: [
            ...p.flags,
            `Clinician Note (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}): ${clinicalNoteInput}`
          ]
        };
      }
      return p;
    }));

    setClinicalNoteInput('');
    setSentNoteSuccess(true);
    setTimeout(() => setSentNoteSuccess(false), 4000);
  };

  return (
    <div className="space-y-6">
      {/* ADM Header Banner */}
      <div className="bg-slate-900 text-white p-6 sm:p-8 rounded-3xl shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                <Stethoscope className="w-3 h-3 text-rose-400" /> Clinical Command Center
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 text-[#7fd6b4] border border-emerald-500/30 text-[10px] font-bold">
                Live Patient Telemetry
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              ADM Executive Patient Monitoring Portal
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Comprehensive clinical dashboard for managing longitudinal patient panels, triaging biometric risk flags, reviewing EKG/blood panels, and issuing direct care directives.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-slate-800/90 px-4 py-2.5 rounded-2xl border border-slate-700 text-xs font-bold self-start sm:self-auto">
            <Users className="w-4 h-4 text-stone-400" />
            <span>Monitored Panel: <strong className="text-white">{patients.length} Active Patients</strong></span>
          </div>
        </div>

        {/* Quick Triage Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800 text-xs">
          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Action Needed / Flags</span>
            <span className="text-lg font-black text-[#f0b45a] mt-0.5 block">
              {patients.filter(p => p.flags.length > 0).length} Patients
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Optimal Recovery</span>
            <span className="text-lg font-black text-orange-400 mt-0.5 block">
              {patients.filter(p => p.readiness.status === 'optimal').length} Patients
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Mean Panel HRV</span>
            <span className="text-lg font-black text-indigo-300 mt-0.5 block">
              {Math.round(patients.reduce((acc, p) => acc + p.metrics.hrv.current, 0) / patients.length)} ms
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/50">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Data Completeness</span>
            <span className="text-lg font-black text-cyan-300 mt-0.5 block">
              {Math.round(patients.reduce((acc, p) => acc + p.dataCompleteness, 0) / patients.length)}% Avg
            </span>
          </div>
        </div>
      </div>

      {/* Consent & Compliance Strip */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-stone-400" aria-hidden="true" /> Consent &amp; Compliance Status
          </span>
          {onNavigateToConsent && (
            <button
              onClick={onNavigateToConsent}
              className="text-[11px] font-bold text-stone-300 hover:bg-[#f4f4f4] px-2.5 py-1 rounded-lg border border-[#e3e3e3] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              Open Privacy &amp; Consent Center
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className={cn("px-2.5 py-1 rounded-lg font-bold border", isGranted('telehealth') ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-200")}>
            Telehealth consent: {isGranted('telehealth') ? 'On file' : 'Not on file'}
          </span>
          <span className={cn("px-2.5 py-1 rounded-lg font-bold border", isGranted('ai_processing') ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200")}>
            AI processing: {isGranted('ai_processing') ? 'Consented' : 'Not consented'}
          </span>
          <span className={cn("px-2.5 py-1 rounded-lg font-bold border", state.hipaaAuthorization ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200")}>
            HIPAA authorization: {state.hipaaAuthorization ? `Signed ${format(new Date(state.hipaaAuthorization.signedAt), 'MMM d, yyyy')}` : 'None signed'}
          </span>
          <span className="px-2.5 py-1 rounded-lg font-bold border bg-slate-100 text-slate-600 border-slate-200 font-mono">
            Policy v{PRIVACY_POLICY_VERSION} {state.policyAcknowledgedVersion === PRIVACY_POLICY_VERSION ? 'acknowledged' : '— acknowledgment needed'}
          </span>
          <span className="px-2.5 py-1 rounded-lg font-bold border bg-slate-100 text-slate-600 border-slate-200">
            {state.audit.length} audit event{state.audit.length === 1 ? '' : 's'}
          </span>
        </div>
        <p className="text-[10px] text-slate-500">
          Showing the consent record held in this browser for {currentUser.name} (demo). In production this panel reads
          each patient's consent ledger from the server, and video visits cannot start without the patient's telehealth
          consent on file.
        </p>
      </div>

      {/* Controls: Search and Triage Filter */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input 
            type="text" 
            placeholder="Search patient name, role, or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500 font-medium"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
          <button
            onClick={() => setFilterRisk('all')}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap",
              filterRisk === 'all' ? "bg-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            All Patients ({patients.length})
          </button>
          <button
            onClick={() => setFilterRisk('flagged')}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap flex items-center gap-1.5",
              filterRisk === 'flagged' ? "bg-rose-600 text-white shadow-sm" : "bg-rose-50 text-rose-700 hover:bg-rose-100"
            )}
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Flagged / Clinical Alerts ({patients.filter(p => p.flags.length > 0).length})
          </button>
          <button
            onClick={() => setFilterRisk('optimal')}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap flex items-center gap-1.5",
              filterRisk === 'optimal' ? "bg-[#0a0a0a] text-white shadow-sm" : "bg-emerald-50 text-orange-500 hover:bg-emerald-100"
            )}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Optimal Recovery ({patients.filter(p => p.readiness.status === 'optimal').length})
          </button>
        </div>
      </div>

      {/* Main Grid: Patient List Cards + Active Patient Clinical Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COLUMN: Patient Panel Cards List */}
        <div className="lg:col-span-5 space-y-3">
          <span className="text-xs font-extrabold uppercase text-slate-500 tracking-wider block px-1">
            Patient Roster ({filteredPatients.length})
          </span>

          <div className="space-y-3">
            {filteredPatients.map(patient => {
              const isSelected = patient.id === selectedPatient.id;
              const hasFlags = patient.flags && patient.flags.length > 0;

              return (
                <div
                  key={patient.id}
                  onClick={() => setSelectedPatientId(patient.id)}
                  className={cn(
                    "p-4 rounded-3xl border transition-all cursor-pointer space-y-3",
                    isSelected
                      ? "bg-[#0a0a0a] text-white border-[#e2452a]"
                      : "bg-white text-[#0a0a0a] border-slate-200 hover:border-[#c9c9c9] hover:bg-[#f4f4f4]"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <HumanAvatar src={patient.avatar} name={patient.name} size={44} className="w-11 h-11 rounded-2xl border border-slate-200 p-0.5" />
                      <div>
                        <h4 className={cn("font-extrabold text-sm", isSelected ? "text-white" : "text-[#0a0a0a]")}>
                          {patient.name}
                        </h4>
                        <p className={cn("text-[11px]", isSelected ? "text-slate-300" : "text-slate-500")}>
                          {patient.age}y {patient.gender} • {patient.lifestylePersona}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className={cn(
                        "px-2.5 py-1 rounded-lg text-[10px] font-black uppercase inline-block",
                        patient.readiness.status === 'optimal' ? "bg-emerald-500/20 text-emerald-700" :
                        patient.readiness.status === 'warning'
                          ? cn("bg-amber-500/20", isSelected ? "text-[#f0b45a]" : "text-amber-700")
                          : cn("bg-rose-500/20", isSelected ? "text-[#ff8a6b]" : "text-[#c9371d]")
                      )}>
                        Readiness {patient.readiness.score}
                      </span>
                    </div>
                  </div>

                  {/* Vitals Row */}
                  <div className={cn(
                    "grid grid-cols-3 gap-2 p-2.5 rounded-2xl text-[11px] font-bold text-center",
                    isSelected ? "bg-slate-800/80 text-slate-200" : "bg-slate-50 text-slate-700"
                  )}>
                    <div>
                      <span className="text-[9px] uppercase text-slate-400 block font-normal">HRV</span>
                      <span className="text-orange-400 font-extrabold">{patient.metrics.hrv.current} ms</span>
                    </div>
                    <div>
                      <span className="text-[9px] uppercase text-slate-400 block font-normal">RHR</span>
                      <span className={cn("font-extrabold", isSelected ? "text-[#c9c9c9]" : "text-[#616161]")}>{patient.metrics.rhr.current} bpm</span>
                    </div>
                    <div>
                      <span className="text-[9px] uppercase text-slate-400 block font-normal">Sleep</span>
                      <span className={cn("font-extrabold", isSelected ? "text-[#c9c9c9]" : "text-[#616161]")}>{patient.metrics.sleep.current} hrs</span>
                    </div>
                  </div>

                  {/* Clinical Alert Flags */}
                  {hasFlags && (
                    <div className={cn(
                      "flex items-center gap-1.5 text-[10px] font-semibold bg-rose-500/10 p-2 rounded-xl border border-rose-500/20",
                      isSelected ? "text-[#ff8a6b]" : "text-[#c9371d]"
                    )}>
                      <AlertTriangle className={cn("w-3.5 h-3.5 flex-shrink-0", isSelected ? "text-[#ff8a6b]" : "text-[#c9371d]")} />
                      <span className="truncate">{patient.flags[0]}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Selected Patient Detailed Clinical Chart & Directive Tool */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            
            {/* Selected Patient Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-4">
                <HumanAvatar src={selectedPatient.avatar} name={selectedPatient.name} size={56} className="w-14 h-14 rounded-2xl border-2 border-[#0a0a0a] p-0.5" />
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 bg-emerald-50 text-orange-500 font-extrabold text-[10px] rounded border border-emerald-200">
                      ID: {selectedPatient.id.toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-bold text-[10px] rounded">
                      {selectedPatient.lifestylePersona}
                    </span>
                  </div>
                  <h3 className="font-black text-xl text-[#0a0a0a]">{selectedPatient.name}</h3>
                  <p className="text-xs text-slate-500">{selectedPatient.role} • {selectedPatient.age} yrs • {selectedPatient.gender}</p>
                </div>
              </div>

              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase font-bold text-slate-400">Readiness Score</span>
                <span className="text-2xl font-black text-orange-400">{selectedPatient.readiness.score} / 100</span>
                <span className="text-[10px] text-slate-500 font-semibold">{selectedPatient.readiness.message}</span>
                {onStartVisit && (
                  <button
                    onClick={() => onStartVisit(selectedPatient)}
                    className="mt-2 px-3.5 py-2 bg-[#0a0a0a] hover:bg-[#e2452a] text-white font-extrabold text-[11px] rounded-xl transition-all inline-flex items-center gap-1.5 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    <Video className="w-3.5 h-3.5" aria-hidden="true" /> Start Video Visit
                  </button>
                )}
              </div>
            </div>

            {/* Biometric Telemetry Matrix */}
            <div>
              <h4 className="font-extrabold text-xs uppercase text-slate-400 tracking-wider mb-3">Live Telemetry &amp; Baseline Diagnostics</h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-slate-400 text-[10px] font-bold block">HRV (24h)</span>
                  <span className="text-lg font-black text-[#0a0a0a]">{selectedPatient.metrics.hrv.current} ms</span>
                  <span className="text-[10px] text-orange-400 font-bold block">Target: &gt;60 ms</span>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-slate-400 text-[10px] font-bold block">Resting Heart Rate</span>
                  <span className="text-lg font-black text-[#0a0a0a]">{selectedPatient.metrics.rhr.current} bpm</span>
                  <span className="text-[10px] text-orange-400 font-bold block">Athletic Norm</span>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-slate-400 text-[10px] font-bold block">Blood Pressure</span>
                  <span className="text-lg font-black text-[#0a0a0a]">118 / 76</span>
                  <span className="text-[10px] text-orange-400 font-bold block">Normotensive</span>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-slate-400 text-[10px] font-bold block">Fasting Glucose</span>
                  <span className="text-lg font-black text-[#0a0a0a]">92 mg/dL</span>
                  <span className="text-[10px] text-cyan-600 font-bold block">CGM In Range</span>
                </div>
              </div>
            </div>

            {/* Active Risk Flags & Clinical Directives List */}
            <div className="space-y-3">
              <h4 className="font-extrabold text-xs uppercase text-slate-400 tracking-wider">Active Clinical Flags &amp; Triage Items</h4>
              
              {selectedPatient.flags.length === 0 ? (
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-stone-400" />
                  <span>No elevated clinical risks or flags. Patient is in optimal recovery range.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedPatient.flags.map((flag, idx) => (
                    <div key={idx} className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                      <span className="leading-relaxed font-semibold">{flag}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Clinician Action Directive Form */}
            <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-orange-400 flex items-center gap-1.5">
                  <Stethoscope className="w-4 h-4 text-stone-400" /> Issue Clinician Note / AI Directive
                </span>
                <span className="text-[10px] text-slate-400">Directly syncs to Patient Phi Chat Inbox</span>
              </div>

              <form onSubmit={handleSendClinicalDirective} className="space-y-3">
                <textarea
                  rows={3}
                  value={clinicalNoteInput}
                  onChange={(e) => setClinicalNoteInput(e.target.value)}
                  placeholder={`Write a direct medical note or training modification for ${selectedPatient.name}... (e.g. 'Reduce Zone 5 sprints today by 30%, increase Magnesium Glycinate to 400mg before bedtime')`}
                  className="w-full p-3 rounded-xl text-xs bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />

                <div className="flex items-center justify-between">
                  {sentNoteSuccess ? (
                    <span className="text-xs font-bold text-orange-400 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Directive dispatched to {selectedPatient.name}!
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400">Dispatched via Encrypted Telemetry Pipe</span>
                  )}

                  <button
                    type="submit"
                    disabled={!clinicalNoteInput.trim()}
                    className="px-4 py-2 bg-[#0a0a0a] hover:bg-[#e2452a] disabled:opacity-50 text-white font-extrabold text-xs rounded-xl transition-all flex items-center gap-2 shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" /> Dispatch Directive
                  </button>
                </div>
              </form>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
