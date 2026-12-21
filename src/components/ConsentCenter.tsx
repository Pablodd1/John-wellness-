import React, { useEffect, useRef, useState } from 'react';
import { UserProfile } from '../types';
import { useAuth } from '../lib/auth';
import { CONSENT_PURPOSES, PRIVACY_POLICY_VERSION, useConsent } from '../lib/consent';
import { MEMORY_STATUS_TEXT, fetchMemoryCount, forgetConversations, useCoachMemory } from '../lib/coachMemory';
import { fetchMyActivity, resetMyActivity, submitDeletionRequest } from '../lib/dataService';
import { useDialogBehavior } from '../lib/useDialog';
import { format, formatDistanceToNowStrict } from 'date-fns';
import {
  ShieldCheck,
  ShieldAlert,
  FileSignature,
  Download,
  Trash2,
  Video,
  Gavel,
  ScrollText,
  History,
  Check,
  X,
  Database,
  EyeOff,
  AlertTriangle,
  Ban,
  Brain,
  MousePointerClick,
} from 'lucide-react';
import { cn } from '../lib/utils';

const HIPAA_SCOPE_OPTIONS = [
  'Lab & bloodwork results',
  'Biomarker history & trends',
  'Supplement regimens',
  'Baseline diagnostics (DEXA, VO2max, EKG)',
  'AI chat transcripts',
  'Clinician notes',
];

const HIPAA_PURPOSE_OPTIONS = [
  'Coordination of treatment with an outside clinician',
  'Insurance claim or reimbursement',
  'Legal request or subpoena response',
  'Other (specified in writing below)',
];

function ConsentToggle({
  granted,
  title,
  onChange,
  disabled,
}: {
  granted: boolean;
  title: string;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={granted}
      aria-label={`${title}: ${granted ? 'on' : 'off'}`}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        'relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        granted ? 'bg-[#0a0a0a] border-[#0a0a0a]' : 'bg-white border-[#c9c9c9]'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-block h-[18px] w-[18px] transform shadow transition-transform',
          granted ? 'bg-white translate-x-[24px]' : 'bg-[#616161] translate-x-[3px]'
        )}
      />
    </button>
  );
}

export function ConsentCenter({
  user,
  staff = false,
  onStartVideoVisit,
}: {
  user: UserProfile;
  /** a staff account: the clinic surface (video-visit consent, disclosure authorization, video visit) is theirs alone */
  staff?: boolean;
  onStartVideoVisit?: () => void;
}) {
  // A member's CuasarX is wellness support: the clinic purpose and forms are not shown to them.
  const purposes = CONSENT_PURPOSES.filter((p) => staff || p.id !== 'telehealth');
  const {
    state,
    isGranted,
    isStale,
    needsPolicyReview,
    grant,
    withdraw,
    signAuthorization,
    revokeAuthorization,
    setDoNotSellOrShare,
    exportData,
    requestDeletion,
    recordAudit,
  } = useConsent();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** whether the deletion request reached the account (null until it was tried) */
  const [deletionSent, setDeletionSent] = useState<boolean | null>(null);

  // The assistant's saved conversations: read once per account so the card can show the count
  const memory = useCoachMemory();
  const memoryErasable = memory.status === 'on' || memory.status === 'paused';
  const [memoryCount, setMemoryCount] = useState<number | null>(null);
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  useEffect(() => {
    if (!memoryErasable) return;
    let alive = true;
    fetchMemoryCount().then((count) => { if (alive) setMemoryCount(count); });
    return () => { alive = false; };
  }, [memoryErasable, user.id]);

  /** Erase every saved conversation on the server, then record it in the audit log. */
  const eraseMemory = async (): Promise<void> => {
    setForgetting(true);
    const erased = await forgetConversations();
    setForgetting(false);
    if (erased !== null) {
      setMemoryCount(0);
      recordAudit('memory_forgotten', `Assistant memory erased — ${erased} saved message${erased === 1 ? '' : 's'} forgotten`, 'data_rights');
    }
    setMemoryNotice(erased === null ? "That didn't go through — please try again." : `Erased — ${erased} message${erased === 1 ? '' : 's'} forgotten. The assistant starts fresh.`);
    setConfirmForget(false);
  };

  const savedLine = memoryNotice ?? (memoryCount === null ? 'Saved messages: not available right now.' : `Saved messages: ${memoryCount}.`);
  const memoryLine = memoryErasable
    ? `${memory.status === 'on' ? 'On by default while you use the assistant. Withdraw AI consent to pause it, or erase everything here.' : MEMORY_STATUS_TEXT.paused} ${savedLine}`
    : MEMORY_STATUS_TEXT[memory.status];

  // Activity signals: the consented events the recommendation highlights learn from.
  // They are keyed by the AUTH account id — `user.id` here is the profile row's id.
  const { user: authUser } = useAuth();
  const authId = authUser?.id ?? (user.demo ? user.id : null);
  const [activityCount, setActivityCount] = useState<number | null>(null);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);
  const [confirmActivityReset, setConfirmActivityReset] = useState(false);
  const [resettingActivity, setResettingActivity] = useState(false);
  const behavioralGranted = isGranted('behavioral_analytics');

  useEffect(() => {
    if (!authId) return;
    let alive = true;
    fetchMyActivity(authId).then((rows) => { if (alive) setActivityCount(rows.length); });
    return () => { alive = false; };
  }, [authId, behavioralGranted]);

  /** Erase the member's interest events, then record it in the audit log. */
  const resetActivity = async (): Promise<void> => {
    if (!authId) return;
    setResettingActivity(true);
    const erased = await resetMyActivity(authId);
    setResettingActivity(false);
    if (erased !== null) {
      setActivityCount(0);
      recordAudit('activity_reset', `Activity signals reset — ${erased} event${erased === 1 ? '' : 's'} erased; product highlights fall back to profile and goals`, 'data_rights');
    }
    setActivityNotice(erased === null ? "That didn't go through — please try again." : `Reset — ${erased} event${erased === 1 ? '' : 's'} erased. Highlights are back to your profile and goals only.`);
    setConfirmActivityReset(false);
  };

  const activityLine = activityNotice ?? (activityCount === null ? 'Activity on file: not available right now.' : `Activity on file: ${activityCount} event${activityCount === 1 ? '' : 's'}.`);

  const grantedCount = purposes.filter(p => isGranted(p.id)).length;
  const staleCount = purposes.filter(p => isStale(p.id)).length;

  /** The request has to reach the owner from any device: it is recorded on the account and raised as an alert. */
  const sendDeletion = async () => {
    const email = authUser?.email ?? null;
    const [recorded] = await Promise.all([
      submitDeletionRequest(email),
      fetch('/api/alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Deletion request', message: `${email ?? 'A member'} asked for account and data deletion. Erase the account within 30 days.` }) }).then((r) => r.ok, () => false),
    ]);
    setDeletionSent(recorded);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-[#e3e3e3] shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-orange-500/10 rounded-xl border border-orange-500/25">
              <ShieldCheck className="w-6 h-6 text-stone-400" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0a0a0a]">Privacy &amp; Consent Center</h1>
              <p className="text-xs text-stone-400 mt-1 max-w-2xl leading-relaxed">
                You decide what happens with your health information. Every purpose below is off until you turn it on,
                you can withdraw any consent at any time, and every change is written to your audit log.
                The full policy is at <a href="/privacy-policy.html" target="_blank" rel="noreferrer" className="underline">privacy-policy.html</a>.
              </p>
            </div>
          </div>
          <div className="flex flex-col items-start sm:items-end gap-1.5 text-[11px]">
            <span className="badge-neutral font-mono">Policy v{PRIVACY_POLICY_VERSION}</span>
            {needsPolicyReview ? (
              <span className="badge-flag"><AlertTriangle className="w-3 h-3" aria-hidden="true" /> Notice not yet acknowledged</span>
            ) : (
              <span className="badge-clinical">
                <Check className="w-3 h-3" aria-hidden="true" />
                Acknowledged {state.policyAcknowledgedAt ? format(new Date(state.policyAcknowledgedAt), 'MMM d, yyyy') : ''} by {state.acknowledgedName}
              </span>
            )}
          </div>
        </div>

        {(needsPolicyReview || staleCount > 0) && (
          <div className="mt-4 p-3.5 bg-amber-500/10 border border-amber-500/25 rounded-xl text-xs text-amber-700 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {needsPolicyReview && 'Our privacy notice was updated — acknowledge it below before further use. '}
              {staleCount > 0 && `${staleCount} consent${staleCount > 1 ? 's were' : ' was'} given under an older policy version — review and re-affirm below.`}
            </span>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-white rounded-xl border border-[#e3e3e3]">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">Purposes enabled</span>
            <span className="text-lg font-bold text-[#0a0a0a]">{grantedCount} / {purposes.length}</span>
          </div>
          <div className="p-3 bg-white rounded-xl border border-[#e3e3e3]">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">{staff ? 'HIPAA authorization' : 'Deletion request'}</span>
            {staff ? (
              <span className={cn("text-sm font-bold", state.hipaaAuthorization ? "text-orange-400" : "text-amber-700")}>
                {state.hipaaAuthorization ? 'On file' : 'None signed'}
              </span>
            ) : (
              <span className={cn("text-sm font-bold", state.deletionRequestedAt ? "text-amber-700" : "text-[#0a0a0a]")}>
                {state.deletionRequestedAt ? 'On file' : 'None requested'}
              </span>
            )}
          </div>
          <div className="p-3 bg-white rounded-xl border border-[#e3e3e3]">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">Audit events</span>
            <span className="text-lg font-bold text-[#0a0a0a]">{state.audit.length}</span>
          </div>
        </div>
      </div>

      {/* Consent Purposes */}
      <section aria-labelledby="purposes-heading" className="space-y-3">
        <h2 id="purposes-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2 px-1">
          <Database className="w-4 h-4 text-stone-400" aria-hidden="true" /> Data-Use Purposes
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {purposes.map(purpose => {
            const granted = isGranted(purpose.id);
            const stale = isStale(purpose.id);
            return (
              <div
                key={purpose.id}
                className={cn(
                  'bg-white p-5 rounded-2xl border shadow-sm space-y-3',
                  stale ? 'border-amber-500/25' : 'border-[#e3e3e3]'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0a0a0a]">{purpose.title}</h3>
                    {purpose.optional ? (
                      <span className="badge-neutral mt-1">Optional</span>
                    ) : (
                      <span className="badge-clinical mt-1">Required for this feature</span>
                    )}
                    {stale && <span className="badge-warm mt-1 ml-1">Under old policy — re-affirm</span>}
                  </div>
                  <ConsentToggle
                    granted={granted}
                    title={purpose.title}
                    onChange={() => (granted ? withdraw(purpose.id) : grant(purpose.id))}
                  />
                </div>

                <p className="text-xs text-stone-400 leading-relaxed">{purpose.summary}</p>

                <div className="text-[11px] space-y-1.5">
                  <span className="font-bold text-[#0a0a0a] block">What this uses:</span>
                  <ul className="space-y-0.5">
                    {purpose.dataUsed.map(item => (
                      <li key={item} className="text-stone-400 flex items-center gap-1.5">
                        <span className="w-1 h-1 rounded-full bg-[#0a0a0a] flex-shrink-0" aria-hidden="true" /> {item}
                      </li>
                    ))}
                  </ul>
                  <p className="text-stone-400 pt-1">
                    <span className="font-bold text-[#0a0a0a]">If you turn this off: </span>
                    {purpose.offConsequence}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-[10px]">
                  {granted ? (
                    <span className="text-orange-400 font-bold flex items-center gap-1">
                      <Check className="w-3 h-3" aria-hidden="true" /> Granted{' '}
                      {state.records[purpose.id].grantedAt && format(new Date(state.records[purpose.id].grantedAt!), 'MMM d, yyyy HH:mm')}
                    </span>
                  ) : state.records[purpose.id].withdrawnAt ? (
                    <span className="text-red-600 font-bold flex items-center gap-1">
                      <Ban className="w-3 h-3" aria-hidden="true" /> Withdrawn{' '}
                      {format(new Date(state.records[purpose.id].withdrawnAt!), 'MMM d, yyyy HH:mm')}
                    </span>
                  ) : (
                    <span className="text-stone-400 font-semibold">Off — no data used for this purpose</span>
                  )}
                  <span className="text-stone-400 font-mono">v{state.records[purpose.id].policyVersion}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* HIPAA Authorization — staff accounts only */}
      {staff && (
        <>
        <section aria-labelledby="hipaa-heading" className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-500/10 rounded-lg border border-amber-500/25">
                <FileSignature className="w-5 h-5 text-amber-700" aria-hidden="true" />
              </div>
              <div>
                <h2 id="hipaa-heading" className="text-sm font-bold text-[#0a0a0a]">Authorization to Disclose Health Information (HIPAA)</h2>
                <p className="text-xs text-stone-400 mt-1 max-w-2xl leading-relaxed">
                  Required before we share your protected health information with anyone outside your care team —
                  another clinic, your insurer, or a legal party. You specify who, what, why, and until when.
                </p>
              </div>
            </div>
          </div>
  
          {state.hipaaAuthorization ? (
            <div className="space-y-3">
              <div className="p-4 bg-orange-500/10 border border-orange-500/25 rounded-xl space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                  <div><span className="font-bold text-[#0a0a0a] block text-[10px] uppercase">Disclose to</span><span className="text-[#3d3d3d]">{state.hipaaAuthorization.recipient}</span></div>
                  <div><span className="font-bold text-[#0a0a0a] block text-[10px] uppercase">Purpose</span><span className="text-[#3d3d3d]">{state.hipaaAuthorization.purpose}</span></div>
                  <div><span className="font-bold text-[#0a0a0a] block text-[10px] uppercase">Signed by</span><span className="text-[#3d3d3d]">{state.hipaaAuthorization.signedName} — {format(new Date(state.hipaaAuthorization.signedAt), 'MMM d, yyyy')}</span></div>
                  <div><span className="font-bold text-[#0a0a0a] block text-[10px] uppercase">Expires</span><span className="text-[#3d3d3d]">{format(new Date(state.hipaaAuthorization.expiresOn), 'MMM d, yyyy')}</span></div>
                </div>
                <div>
                  <span className="font-bold text-[#0a0a0a] block text-[10px] uppercase">Information covered</span>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {state.hipaaAuthorization.informationScope.map(item => (
                      <span key={item} className="badge-clinical">{item}</span>
                    ))}
                  </div>
                </div>
              </div>
              {!confirmRevoke ? (
                <button
                  onClick={() => setConfirmRevoke(true)}
                  className="text-xs font-bold text-red-600 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-red-500/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
                >
                  Revoke this authorization
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-stone-400">Revocation stops disclosure going forward — it does not recall information already shared. Confirm?</span>
                  <button
                    onClick={() => { revokeAuthorization(); setConfirmRevoke(false); }}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
                  >
                    Yes, revoke
                  </button>
                  <button
                    onClick={() => setConfirmRevoke(false)}
                    className="px-3 py-1.5 bg-white border border-[#e3e3e3] hover:bg-[#f4f4f4] font-bold rounded-lg text-[#0a0a0a] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="btn-ink px-4 py-2 text-xs inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              <FileSignature className="w-3.5 h-3.5" aria-hidden="true" /> Authorize a disclosure
            </button>
          )}
        </section>
  
        {/* Telehealth status */}
        <section aria-labelledby="telehealth-heading" className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-orange-500/10 rounded-lg border border-orange-500/25">
              <Video className="w-5 h-5 text-stone-400" aria-hidden="true" />
            </div>
            <div className="flex-1">
              <h2 id="telehealth-heading" className="text-sm font-bold text-[#0a0a0a]">Telehealth Informed Consent</h2>
              <p className="text-xs text-stone-400 mt-1 leading-relaxed max-w-2xl">
                Many US states require informed consent before receiving care by telemedicine. Your status:{' '}
                {isGranted('telehealth') ? (
                  <span className="font-bold text-orange-400">on file — video visits are enabled.</span>
                ) : (
                  <span className="font-bold text-amber-700">not on file — you will be asked to review and sign before joining a visit.</span>
                )}
              </p>
            </div>
            {onStartVideoVisit && (
              <button
                onClick={onStartVideoVisit}
                className="btn-ink px-3.5 py-2 text-xs inline-flex items-center gap-1.5 self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" aria-hidden="true" /> Start a video visit
              </button>
            )}
          </div>
        </section>
        </>
      )}

      {/* Privacy Rights */}
      <section aria-labelledby="rights-heading" className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-4">
        <h2 id="rights-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <Gavel className="w-4 h-4 text-stone-400" aria-hidden="true" /> Your Privacy Rights
        </h2>

        <div className="flex items-start justify-between gap-4 p-4 bg-white rounded-xl border border-[#e3e3e3]">
          <div>
            <span className="text-xs font-bold text-[#0a0a0a] block">Do Not Sell or Share My Personal Information</span>
            <span className="text-[11px] text-stone-400 block mt-0.5">Opt out under the CPRA and similar state laws. Cross-context behavioral advertising and data sales are stopped.</span>
          </div>
          <ConsentToggle
            granted={state.doNotSellOrShare}
            title="Do Not Sell or Share"
            onChange={() => setDoNotSellOrShare(!state.doNotSellOrShare)}
          />
        </div>

        {/* Assistant memory */}
        <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
          <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5"><Brain className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Assistant memory</span>
          <p className="text-[11px] text-stone-400 leading-relaxed">The assistant saves your questions and its replies — from chat, voice and Quick Assist — so it can answer from your own history next time, on any device. Only your account can read them.</p>
          <p className="text-[11px] text-[#0a0a0a] leading-relaxed" role="status">{memoryLine}</p>

          {memoryErasable && !confirmForget && (
            <button
              type="button"
              onClick={() => { setMemoryNotice(null); setConfirmForget(true); }}
              disabled={forgetting}
              className="btn-subtle relative before:absolute before:inset-x-0 before:-top-2 before:-bottom-2 before:content-[''] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Forget conversations
            </button>
          )}

          {memoryErasable && confirmForget && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { void eraseMemory(); }}
                disabled={forgetting}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
              >
                Erase every saved conversation
              </button>
              <button
                type="button"
                onClick={() => setConfirmForget(false)}
                className="px-3 py-1.5 bg-white border border-[#e3e3e3] text-xs font-bold rounded-lg text-[#0a0a0a] hover:bg-[#f4f4f4] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-pointer"
              >
                Keep them
              </button>
            </div>
          )}
        </div>

        {/* Activity signals (recommendation interests) */}
        <div className="p-4 bg-white rounded-xl border border-[#e3e3e3] space-y-2">
          <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5"><MousePointerClick className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Activity signals</span>
          <p className="text-[11px] text-stone-400 leading-relaxed">While Product Analytics is on, the products you open tune which items get highlighted for you — every score shows its reasons. This is your own activity only, and the interest part can be erased here without touching anything else.</p>
          <p className="text-[11px] text-[#0a0a0a] leading-relaxed" role="status">{behavioralGranted ? activityLine : 'Product Analytics is off — highlights come from your profile and goals only. ' + activityLine}</p>

          {!confirmActivityReset && (
            <button
              type="button"
              onClick={() => { setActivityNotice(null); setConfirmActivityReset(true); }}
              disabled={resettingActivity}
              className="btn-subtle relative before:absolute before:inset-x-0 before:-top-2 before:-bottom-2 before:content-[''] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Reset my activity signals
            </button>
          )}

          {behavioralGranted && confirmActivityReset && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { void resetActivity(); }}
                disabled={resettingActivity}
                className="relative before:absolute before:inset-x-0 before:-top-2 before:-bottom-2 before:content-[''] px-3 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
              >
                Erase my activity events
              </button>
              <button
                type="button"
                onClick={() => setConfirmActivityReset(false)}
                className="relative before:absolute before:inset-x-0 before:-top-2 before:-bottom-2 before:content-[''] px-3 py-1.5 bg-white border border-[#e3e3e3] text-xs font-bold rounded-lg text-[#0a0a0a] hover:bg-[#f4f4f4] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-pointer"
              >
                Keep them
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 border border-[#e3e3e3] rounded-xl space-y-2">
            <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5"><Download className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Export my data</span>
            <p className="text-[11px] text-stone-400 leading-relaxed">Download everything this app holds about you — profile, metrics, and your full consent ledger — as a machine-readable JSON file.</p>
            <button
              onClick={() => exportData(user)}
              className="btn-subtle px-3 py-1.5 text-xs inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download JSON export
            </button>
          </div>

          <div className="p-4 border border-red-500/25 rounded-xl space-y-2 bg-red-500/[0.06]">
            <span className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5"><Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" /> Delete my data</span>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              {state.deletionRequestedAt ? (
                user.demo
                  ? 'Request recorded. The fictional demo keeps nothing on a server — closing this tab discards the profile.'
                  : <>Request recorded {format(new Date(state.deletionRequestedAt), 'MMM d, yyyy HH:mm')}. {deletionSent === false ? 'It could not be sent from this device — please also write to jasmelacosta@gmail.com.' : 'It was sent to us.'} Your account and data are erased within 30 days, except what we must keep by law. You can still withdraw specific purposes meanwhile.</>
              ) : (
                'Ask us to erase your account and health data, including every saved assistant conversation. We keep only what the law requires and tell you what that is.'
              )}
            </p>
            {state.deletionRequestedAt ? (
              <span className="badge-flag">Deletion request on file</span>
            ) : !confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="px-3 py-1.5 text-xs font-bold text-red-600 border border-red-500/25 hover:bg-red-500/10 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
              >
                Request deletion
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => { requestDeletion(); setConfirmDelete(false); void eraseMemory(); if (!user.demo) void sendDeletion(); }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 cursor-pointer"
                >
                  Confirm deletion request
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 bg-white border border-[#e3e3e3] text-xs font-bold rounded-lg text-[#0a0a0a] hover:bg-[#f4f4f4] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Audit Log */}
      <section aria-labelledby="audit-heading" className="bg-white p-6 rounded-2xl border border-[#e3e3e3] shadow-sm space-y-3">
        <h2 id="audit-heading" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <History className="w-4 h-4 text-stone-400" aria-hidden="true" /> Consent Audit Log
          <span className="badge-neutral">{state.audit.length} events</span>
        </h2>
        {state.audit.length === 0 ? (
          <p className="text-xs text-stone-400 p-4 bg-white rounded-xl border border-[#e3e3e3]">
            No events yet. Every grant, withdrawal, signature, export, and deletion request will appear here with a timestamp.
          </p>
        ) : (
          <ul className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {state.audit.map(event => (
              <li key={event.id} className="p-3 bg-white rounded-xl border border-[#e3e3e3] flex items-start gap-3 text-xs">
                <span className={cn(
                  'p-1.5 rounded-lg flex-shrink-0',
                  event.action === 'withdrawn' || event.action === 'deletion_requested' || event.action === 'memory_forgotten' || event.action === 'activity_reset' || event.action === 'authorization_revoked'
                    ? 'bg-red-500/10 text-red-600'
                    : 'bg-emerald-500/10 text-emerald-700'
                )}>
                  {event.action === 'withdrawn' || event.action === 'authorization_revoked' ? <X className="w-3 h-3" aria-hidden="true" /> :
                   event.action === 'deletion_requested' || event.action === 'memory_forgotten' || event.action === 'activity_reset' ? <Trash2 className="w-3 h-3" aria-hidden="true" /> :
                   event.action === 'exported' ? <Download className="w-3 h-3" aria-hidden="true" /> :
                   event.action === 'policy_acknowledged' ? <ScrollText className="w-3 h-3" aria-hidden="true" /> :
                   event.action === 'authorization_signed' ? <FileSignature className="w-3 h-3" aria-hidden="true" /> :
                   event.action === 'visit_completed' ? <Video className="w-3 h-3" aria-hidden="true" /> :
                   <Check className="w-3 h-3" aria-hidden="true" />}
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-[#0a0a0a] block capitalize">{event.action.replace(/_/g, ' ')}</span>
                  <span className="text-stone-400 leading-relaxed block">{event.detail}</span>
                  <span className="text-[10px] text-stone-400 block mt-0.5 font-mono">
                    {format(new Date(event.ts), 'MMM d, yyyy HH:mm:ss')} • {formatDistanceToNowStrict(new Date(event.ts))} ago • subject: {event.subject.replace(/_/g, ' ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[11px] text-stone-400 px-1 flex items-start gap-1.5">
        <EyeOff className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
        Demo note: your consent choices, signatures and this history are saved only in this browser for now — nothing is sent anywhere. In the full version they are stored securely on our servers.
      </p>

      {authModalOpen && (
        <HipaaAuthorizationModal
          user={user}
          onClose={() => setAuthModalOpen(false)}
          onSigned={() => { setAuthModalOpen(false); }}
          signAuthorization={signAuthorization}
        />
      )}
    </div>
  );
}

function HipaaAuthorizationModal({
  user,
  onClose,
  onSigned,
  signAuthorization,
}: {
  user: UserProfile;
  onClose: () => void;
  onSigned: () => void;
  signAuthorization: (input: { signedName: string; recipient: string; informationScope: string[]; purpose: string; expiresOn: string }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  useDialogBehavior({ containerRef, active: true, onEscape: onClose });

  const defaultExpiry = new Date();
  defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 1);

  const [recipient, setRecipient] = useState('');
  const [purpose, setPurpose] = useState(HIPAA_PURPOSE_OPTIONS[0]);
  const [otherPurpose, setOtherPurpose] = useState('');
  const [scope, setScope] = useState<string[]>([]);
  const [expiresOn, setExpiresOn] = useState(defaultExpiry.toISOString().slice(0, 10));
  const [signature, setSignature] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggleScope = (item: string) => {
    setScope(prev => prev.includes(item) ? prev.filter(s => s !== item) : [...prev, item]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) { setError('Name the person or organization who will receive the information.'); return; }
    if (scope.length === 0) { setError('Select at least one category of information to disclose.'); return; }
    if (purpose === HIPAA_PURPOSE_OPTIONS[3] && !otherPurpose.trim()) { setError('Describe the "other" purpose you selected.'); return; }
    if (signature.trim().length < 2) { setError('Type your full name as an electronic signature.'); return; }
    if (!expiresOn) { setError('Set an expiration date. HIPAA authorizations must expire by event or date.'); return; }

    signAuthorization({
      signedName: signature.trim(),
      recipient: recipient.trim(),
      informationScope: scope,
      purpose: purpose === HIPAA_PURPOSE_OPTIONS[3] ? `Other: ${otherPurpose.trim()}` : purpose,
      expiresOn,
    });
    onSigned();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hipaa-modal-title"
        tabIndex={-1}
        className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-[#e3e3e3] space-y-4 max-h-[90vh] overflow-y-auto focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#e3e3e3]">
          <h2 id="hipaa-modal-title" className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-amber-700" aria-hidden="true" /> Authorization to Use &amp; Disclose Protected Health Information
          </h2>
          <button
            onClick={onClose}
            aria-label="Close authorization form"
            className="p-1.5 text-stone-400 hover:text-[#0a0a0a] hover:bg-[#f4f4f4] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="hipaa-recipient" className="block font-bold text-[#0a0a0a] mb-1">Disclose to (person or organization) <span className="text-red-600">*</span></label>
            <input
              id="hipaa-recipient"
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="e.g. Dr. Miriam Chen, Austin Cardiology Associates"
              className="w-full px-3 py-2 rounded-lg border border-[#e3e3e3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
            />
          </div>

          <fieldset>
            <legend className="font-bold text-[#0a0a0a] mb-1.5">Information to disclose <span className="text-red-600">*</span></legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {HIPAA_SCOPE_OPTIONS.map(item => (
                <label key={item} className="flex items-center gap-2 p-2 rounded-lg border border-[#e3e3e3] hover:bg-[#f4f4f4] cursor-pointer text-[#0a0a0a]">
                  <input
                    type="checkbox"
                    checked={scope.includes(item)}
                    onChange={() => toggleScope(item)}
                    className="accent-orange-500 w-3.5 h-3.5"
                  />
                  <span className="text-[11px]">{item}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="hipaa-purpose" className="block font-bold text-[#0a0a0a] mb-1">Purpose of disclosure <span className="text-red-600">*</span></label>
            <select
              id="hipaa-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#e3e3e3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white cursor-pointer"
            >
              {HIPAA_PURPOSE_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
            {purpose === HIPAA_PURPOSE_OPTIONS[3] && (
              <input
                type="text"
                value={otherPurpose}
                onChange={(e) => setOtherPurpose(e.target.value)}
                aria-label="Describe the other purpose"
                placeholder="Describe the purpose…"
                className="mt-2 w-full px-3 py-2 rounded-lg border border-[#e3e3e3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
              />
            )}
          </div>

          <div>
            <label htmlFor="hipaa-expiry" className="block font-bold text-[#0a0a0a] mb-1">Expires on <span className="text-red-600">*</span></label>
            <input
              id="hipaa-expiry"
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#e3e3e3] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white cursor-pointer"
            />
          </div>

          <div>
            <label htmlFor="hipaa-signature" className="block font-bold text-[#0a0a0a] mb-1">
              Electronic signature (type your full name as it appears on your profile: {user.name}) <span className="text-red-600">*</span>
            </label>
            <input
              id="hipaa-signature"
              type="text"
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder="Your full legal name"
              autoComplete="name"
              className="w-full px-3 py-2 rounded-lg border border-[#e3e3e3] bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
            />
          </div>

          <div className="p-3 bg-white border border-[#e3e3e3] rounded-lg text-[11px] text-stone-400 space-y-1">
            <p><span className="font-bold text-[#0a0a0a]">Your rights:</span> You may revoke this authorization at any time in writing through the Privacy Center. Revocation stops future disclosures but cannot recall information already released. Treatment, payment, and health-care operations may proceed without this authorization as permitted by law.</p>
            <p><span className="font-bold text-[#0a0a0a]">Redisclosure:</span> Information disclosed under this authorization may be redisclosed by the recipient and no longer protected by federal privacy rules.</p>
          </div>

          {error && (
            <p role="alert" className="text-[11px] text-red-600 font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" /> {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="btn-subtle px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-ink px-4 py-2 text-xs inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" /> Sign authorization
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
