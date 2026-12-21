import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UserProfile } from '../types';
import {
  ConsentPurposeId,
  ConsentRecord,
  ConsentState,
  ConsentAuditEvent,
  ConsentAuditAction,
  ConsentSubject,
  ConsentMethod,
  HipaaAuthorization
} from '../types';

/**
 * Consent & compliance store.
 *
 * This is a client-side reference implementation: consent records, the HIPAA-style
 * authorization, and the audit log persist to this browser's localStorage only.
 * In production this module would be replaced with server-side persistence
 * (e.g. a `consent_records` + `consent_audit` table in Supabase) so the trail is
 * tamper-evident and follows the patient across devices. The API surface below is
 * shaped so that swap is a change of implementation, not of call sites.
 */

export const PRIVACY_POLICY_VERSION = '2026-12.5';

/** True only when the member explicitly turned a purpose off — never having turned it on is not a withdrawal. */
export function isWithdrawn(record: ConsentRecord | undefined): boolean {
  return Boolean(record && !record.granted && record.withdrawnAt);
}

export type ConsentPurposeInfo = {
  id: ConsentPurposeId;
  title: string;
  summary: string;
  dataUsed: string[];
  offConsequence: string;
  optional: boolean;
};

export const CONSENT_PURPOSES: ConsentPurposeInfo[] = [
  {
    id: 'telehealth',
    title: 'Telemedicine Video Visits',
    summary: 'Identifies you and opens a private video session with your clinician, and keeps a record that you gave informed consent for telehealth care.',
    dataUsed: ['Name & date of birth', 'Camera & microphone during the visit', 'Visit time & duration'],
    offConsequence: 'Video visits are disabled. All other features keep working; you can still message your clinician.',
    optional: false,
  },
  {
    id: 'ai_processing',
    title: 'AI Assistant & Voice',
    summary: 'Lets the assistant answer open questions with a live AI model and speak with a synthesised voice. In the fictional demo only the character’s sample facts and what you type or say are sent, under a short rate-limited session, and nothing is stored on a server. For members, the health information in your profile and anything you type or dictate are sent to generate insights, and your conversations are saved so the assistant remembers you next time. Spoken audio is transcribed by your browser’s speech service. Answers are educational — never a diagnosis, a prescription or a dose change.',
    dataUsed: ['Profile metrics (sleep, HRV, RHR)', 'Symptoms & messages you type or dictate', 'Lab values, health history, goals, regimen and calendar times and types', 'Spoken audio, transcribed by your browser’s speech service', 'Reply text, read aloud by your browser’s speech service', "Your questions and the assistant's replies, kept as its memory"],
    offConsequence: 'The AI assistant and voice are paused at once: nothing more is sent, playback stops and the microphone is released. Conversations already saved stay stored until you press "Forget conversations" in Your Privacy Rights.',
    optional: true,
  },
  {
    id: 'wearable_sync',
    title: 'Wearable & Device Sync',
    summary: 'Imports sleep, heart-rate variability, resting heart rate and recovery data from connected devices (WHOOP, Oura, Garmin) into your profile.',
    dataUsed: ['A connection token for each linked service', 'Sleep / HRV / resting heart rate / readiness readings'],
    offConsequence: 'Existing synced data is kept; new readings are not imported and readiness scores go stale.',
    optional: true,
  },
  {
    id: 'research_deidentified',
    title: 'De-identified Research',
    summary: 'Contributes your data to research after identifiers (name, email, device IDs) are removed. You are never identified in outputs.',
    dataUsed: ['De-identified biomarkers & regimens'],
    offConsequence: 'Your data is excluded from all research datasets, including already-exported de-identified batches where technically feasible.',
    optional: true,
  },
  {
    id: 'community_sharing',
    title: 'Peer Network Sharing',
    summary: 'Shares the metrics you select (readiness, protocols, check-ins) with community groups and peer matches.',
    dataUsed: ['Metrics you explicitly post', 'Your display name & avatar'],
    offConsequence: 'Your posts stop appearing in community feeds and peer matching is turned off.',
    optional: true,
  },
  {
    id: 'behavioral_analytics',
    title: 'Product Analytics (How You Use the App)',
    summary: 'Records a short list of in-app events — pages viewed, cart and checkout steps, placed orders, voice command types — plus UX signals: clicks flagged as frustration (rapid "rage" clicks and clicks on things that do nothing) and cursor-dwell attention counts. While it stays on, the products you open also tune which items are highlighted for you, with the reason printed on every score. Everything is stored under a session ID (plus your account ID when you are signed in), so the team can see how testers use the platform and improve it.',
    dataUsed: ['Pages & tabs you open', 'Cart & checkout steps, order totals', 'Which products you open (product views)', 'Voice command types (never a recording or transcript)', 'Friction flags & attention counts in coarse grid cells — never raw cursor paths, search terms, or transcripts', 'A session ID, and your account ID when signed in'],
    offConsequence: 'Recording stops, the personal product highlights fall back to your profile and goals alone, and nothing more is saved. What was already recorded stays until you press "Reset my activity signals" in Your Privacy Rights.',
    optional: true,
  },
  {
    id: 'marketing',
    title: 'Product & Marketing Communications',
    summary: 'Sends offers, newsletters, and product recommendations based on your profile. Service messages (order status) are always sent regardless.',
    dataUsed: ['Email address', 'Purchase & browsing history'],
    offConsequence: 'You only receive service messages, such as order status. No feature changes.',
    optional: true,
  },
];

const STORAGE_KEY = 'cx_consent_state_v1';
const MAX_AUDIT_EVENTS = 200;

const PURPOSE_IDS: ConsentPurposeId[] = ['telehealth', 'ai_processing', 'wearable_sync', 'research_deidentified', 'community_sharing', 'marketing', 'behavioral_analytics'];

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `cx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultRecord(purpose: ConsentPurposeId): ConsentRecord {
  return { purpose, granted: false, grantedAt: null, withdrawnAt: null, policyVersion: PRIVACY_POLICY_VERSION, method: null };
}

function defaultState(): ConsentState {
  const records = {} as Record<ConsentPurposeId, ConsentRecord>;
  PURPOSE_IDS.forEach(id => { records[id] = defaultRecord(id); });
  return {
    records,
    audit: [],
    hipaaAuthorization: null,
    doNotSellOrShare: false,
    policyAcknowledgedVersion: null,
    acknowledgedName: null,
    policyAcknowledgedAt: null,
    deletionRequestedAt: null,
  };
}

function loadState(storageKey: string): ConsentState {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    return {
      ...base,
      ...parsed,
      records: { ...base.records, ...(parsed.records ?? {}) },
      audit: Array.isArray(parsed.audit) ? parsed.audit.slice(0, MAX_AUDIT_EVENTS) : [],
    };
  } catch {
    return base;
  }
}

export interface ConsentContextValue {
  state: ConsentState;
  isGranted: (purpose: ConsentPurposeId) => boolean;
  isStale: (purpose: ConsentPurposeId) => boolean;
  needsPolicyReview: boolean;
  grant: (purpose: ConsentPurposeId, method?: ConsentMethod) => void;
  withdraw: (purpose: ConsentPurposeId) => void;
  acknowledgePolicy: (name: string) => void;
  signAuthorization: (input: Omit<HipaaAuthorization, 'id' | 'signedAt' | 'policyVersion'>) => void;
  revokeAuthorization: () => void;
  setDoNotSellOrShare: (value: boolean) => void;
  exportData: (user: UserProfile) => void;
  requestDeletion: () => void;
  recordAudit: (action: ConsentAuditAction, detail: string, subject?: ConsentSubject) => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function ConsentProvider({ children, scope }: { children: React.ReactNode; scope: string }) {
  const storageKey = STORAGE_KEY + ":" + scope;
  const [state, setState] = useState<ConsentState>(() => loadState(storageKey));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Storage full or blocked (private mode): keep working in-memory.
    }
  }, [state, storageKey]);

  const recordAudit = useCallback((action: ConsentAuditAction, detail: string, subject: ConsentSubject = 'policy') => {
    const event: ConsentAuditEvent = { id: makeId(), ts: new Date().toISOString(), subject, action, detail };
    setState(prev => ({ ...prev, audit: [event, ...prev.audit].slice(0, MAX_AUDIT_EVENTS) }));
  }, []);

  const grant = useCallback((purpose: ConsentPurposeId, method: ConsentMethod = 'check-action') => {
    setState(prev => ({
      ...prev,
      records: {
        ...prev.records,
        [purpose]: { purpose, granted: true, grantedAt: new Date().toISOString(), withdrawnAt: null, policyVersion: PRIVACY_POLICY_VERSION, method },
      },
    }));
    const info = CONSENT_PURPOSES.find(p => p.id === purpose);
    recordAudit('granted', `${info?.title ?? purpose} consent granted (${method}, policy v${PRIVACY_POLICY_VERSION})`, purpose);
  }, [recordAudit]);

  const withdraw = useCallback((purpose: ConsentPurposeId) => {
    setState(prev => ({
      ...prev,
      records: {
        ...prev.records,
        [purpose]: { ...prev.records[purpose], granted: false, withdrawnAt: new Date().toISOString() },
      },
    }));
    const info = CONSENT_PURPOSES.find(p => p.id === purpose);
    recordAudit('withdrawn', `${info?.title ?? purpose} consent withdrawn — processing stops going forward`, purpose);
  }, [recordAudit]);

  const acknowledgePolicy = useCallback((name: string) => {
    setState(prev => ({
      ...prev,
      policyAcknowledgedVersion: PRIVACY_POLICY_VERSION,
      acknowledgedName: name,
      policyAcknowledgedAt: new Date().toISOString(),
    }));
    recordAudit('policy_acknowledged', `Privacy notice & terms acknowledged by ${name} (electronic signature, v${PRIVACY_POLICY_VERSION})`);
  }, [recordAudit]);

  const signAuthorization = useCallback((input: Omit<HipaaAuthorization, 'id' | 'signedAt' | 'policyVersion'>) => {
    const authorization: HipaaAuthorization = {
      ...input,
      id: makeId(),
      signedAt: new Date().toISOString(),
      policyVersion: PRIVACY_POLICY_VERSION,
    };
    setState(prev => ({ ...prev, hipaaAuthorization: authorization }));
    recordAudit('authorization_signed', `HIPAA authorization signed by ${authorization.signedName} — disclose ${authorization.informationScope.join(', ')} to ${authorization.recipient} until ${authorization.expiresOn}`, 'hipaa_authorization');
  }, [recordAudit]);

  const revokeAuthorization = useCallback(() => {
    setState(prev => {
      if (!prev.hipaaAuthorization) return prev;
      return { ...prev, hipaaAuthorization: null };
    });
    recordAudit('authorization_revoked', 'HIPAA authorization revoked — disclosure stops going forward; prior disclosures not retroactively affected', 'hipaa_authorization');
  }, [recordAudit]);

  const setDoNotSellOrShare = useCallback((value: boolean) => {
    setState(prev => ({ ...prev, doNotSellOrShare: value }));
    recordAudit(value ? 'granted' : 'withdrawn', `Do Not Sell or Share preference turned ${value ? 'ON' : 'OFF'}`, 'data_rights');
  }, [recordAudit]);

  const exportData = useCallback((user: UserProfile) => {
    const payload = {
      exportedAt: new Date().toISOString(),
      policyVersion: PRIVACY_POLICY_VERSION,
      notice: 'Machine-readable export of the data this app holds about you (GDPR Art. 20 / CPRA access).',
      profile: user,
      consent: state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `cuasarx-data-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    recordAudit('exported', `Data export downloaded (${JSON.stringify(payload).length.toLocaleString()} bytes)`, 'data_rights');
  }, [state, recordAudit]);

  const requestDeletion = useCallback(() => {
    setState(prev => ({ ...prev, deletionRequestedAt: new Date().toISOString() }));
    recordAudit('deletion_requested', 'Deletion request recorded — the account and data are erased within 30 days, except data we must retain by law', 'data_rights');
  }, [recordAudit]);

  const isGranted = useCallback((purpose: ConsentPurposeId) => Boolean(state.records[purpose]?.granted && state.records[purpose]?.policyVersion === PRIVACY_POLICY_VERSION), [state.records]);
  const isStale = useCallback((purpose: ConsentPurposeId) => {
    const record = state.records[purpose];
    return Boolean(record?.granted && record.policyVersion !== PRIVACY_POLICY_VERSION);
  }, [state.records]);
  const needsPolicyReview = state.policyAcknowledgedVersion !== PRIVACY_POLICY_VERSION;

  const value = useMemo<ConsentContextValue>(() => ({
    state,
    isGranted,
    isStale,
    needsPolicyReview,
    grant,
    withdraw,
    acknowledgePolicy,
    signAuthorization,
    revokeAuthorization,
    setDoNotSellOrShare,
    exportData,
    requestDeletion,
    recordAudit,
  }), [state, isGranted, isStale, needsPolicyReview, grant, withdraw, acknowledgePolicy, signAuthorization, revokeAuthorization, setDoNotSellOrShare, exportData, requestDeletion, recordAudit]);

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) throw new Error('useConsent must be used inside <ConsentProvider>');
  return ctx;
}
