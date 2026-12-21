import { format, isToday } from 'date-fns';
import type { CalendarEvent, Product, UserProfile } from '../types';
import type { AppProfile } from './auth';

export const slots = ['AM', 'Midday', 'PM'] as const;
export type Slot = typeof slots[number];

export function slotFor(p: Product): Slot {
  const time = p.timing || '';
  if (/bed|evening|night|dinner|\bpm\b/i.test(time)) return 'PM';
  if (/midday|mid-day|noon|lunch|mid-morning/i.test(time)) return 'Midday';
  if (/morning|waking|breakfast|\bam\b/i.test(time)) return 'AM';
  return 'Midday';
}

export function scheduled(p: Product) {
  return ['owned', 'running_low'].includes(p.status) && p.riskLevel === 'low'
    && ['Nutrition', 'Recovery', 'Hydration', 'Nootropic'].includes(p.category);
}

/** A sample pouch built from the profile: in the session it was bought (id `sample-<slot>`), and after a
 *  reload, when it comes back from the member's saved regimen under its name. */
export function isSamplePouch(p: Product) {
  return /^sample-(am|midday|pm)$/.test(p.id) || /^KEEL SAMPLE (AM|MIDDAY|PM) · /.test(p.name);
}

// A pack is one priced demo SKU, with its own contents and time window.
// No custom items, unverified products or clinician-only products enter checkout.
// On the demo profiles a purchased pouch is the whole pack for its time of day (it replaced the
// fictional starter). A member's pack keeps everything they bought for that time of day.
export function packsFor(user: UserProfile) {
  return slots.map(slot => {
    const pouch = user.demo && user.inventory.find(p => scheduled(p) && p.id === 'sample-' + slot.toLowerCase() && canPurchase(p, user));
    if (pouch) return { slot, items: [pouch], product: pouch };
    const items = user.inventory.filter(p => scheduled(p) && slotFor(p) === slot
      && !(user.demo && p.id.startsWith('sample-')) && canPurchase(p, user));
    const product: Product = {
      id: 'keel-' + slot.toLowerCase() + '-' + items.map(p => p.id).sort().join('-'),
      name: 'KEEL ' + slot + ' · ' + items.map(p => p.name.split(' (')[0]).join(' + '),
      description: items.map(p => p.name).join(', '), category: 'Nutrition',
      status: 'owned', riskLevel: 'low', timing: slot,
      price: items.reduce((sum, p) => sum + (p.price ?? 0), 0),
    };
    return { slot, items, product };
  });
}

export function demoProfile(seed: UserProfile): UserProfile {
  const at = (hour: number, minute = 0) => {
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const calendar: CalendarEvent[] = [
    { id: 'training', title: seed.trainingPlan.type + ' · ' + seed.trainingPlan.duration + ' min',
      starts_at: at(seed.id === 'u1' ? 18 : 8, 30), location: null, kind: 'training' },
  ];
  if (seed.id === 'u1') calendar.unshift(
    { id: 'labs', title: 'Review blood panel with clinician', starts_at: at(9), location: 'Video', kind: 'appointment' },
    { id: 'work', title: 'Team planning', starts_at: at(12, 30), location: null, kind: 'meeting' },
  );
  const base = { ...seed, calendar };
  try {
    const saved = JSON.parse(sessionStorage.getItem('keel-demo-v2-' + seed.id) || 'null');
    if (saved?.id === seed.id && saved.date === format(new Date(), 'yyyy-MM-dd')) return saved;
  } catch { /* Storage is optional. */ }
  return base;
}

const MEMBER_PERSONAS = ['High-Stress Executive / Zero-Time', 'Peak Endurance Athlete', 'Biohacking Enthusiast', 'Recreational Maintenance'] as const;

/** The saved lifestyle persona, or the neutral default when nothing (valid) is stored. */
export function memberPersona(profile: AppProfile | null): UserProfile['lifestylePersona'] {
  return MEMBER_PERSONAS.find((p) => p === profile?.lifestyle_persona) ?? 'Recreational Maintenance';
}

export function memberProfile(id: string, profile: AppProfile | null): UserProfile {
  const zero = { current: 0, trend: [] };
  const target = { current: 0, target: 0 };
  return {
    id, name: profile?.name || 'Member', role: 'Member', age: (profile?.baseline_diagnostics as { demographics?: { age?: number } } | null | undefined)?.demographics?.age ?? 0, gender: '', avatar: '',
    lifestylePersona: memberPersona(profile), goals: profile?.goals ?? [],
    baselineDiagnostics: profile?.baseline_diagnostics ?? undefined,
    inventory: [], flags: [], dataCompleteness: 0,
    readiness: { score: 0, status: 'low', message: 'No readiness assessment' },
    metrics: { sleep: zero, hrv: zero, rhr: zero, trainingLoad: 0 },
    trainingPlan: { type: '', duration: 0, intensity: '', reason: '' },
    nutrition: { calories: target, protein: target, carbs: target, fat: target, hydration: target },
  };
}

export function today(user: UserProfile) {
  return (user.calendar ?? []).filter(e => isToday(new Date(e.starts_at)))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function planFor(user: UserProfile) {
  const events = today(user);
  const training = events.find(e => e.kind === 'training');
  const busyLunch = events.some(e => e.kind === 'meeting' && new Date(e.starts_at).getHours() === 12);
  const labs = user.baselineDiagnostics?.bloodwork;
  const history = user.baselineDiagnostics?.medicalHistory;
  const device = user.demo && user.device && user.device !== 'Off' ? user.device : null;
  const readings = device ? device + (user.demo ? ' sample · ' : ' readings · ') + user.metrics.sleep.current + ' h sleep · HRV ' + user.metrics.hrv.current + ' ms · resting HR ' + user.metrics.rhr.current + ' bpm' : '';
  const question = !user.goals?.length ? 'Which goal would you like to focus on?'
    : !history?.medicationsPeptides?.some(x => x.trim()) ? 'Would you like to add any current medications before reviewing supplements?'
    : !history?.allergies?.some(x => x.trim()) ? 'Are there any allergies you want to flag?' : '';
  const slotSummary = slots.map(slot => {
    const items = user.inventory.filter(p => scheduled(p) && !excludedProduct(user, p) && slotFor(p) === slot);
    return slot + ' · ' + (items.map(p => p.name.split(' (')[0] + (user.completed?.includes(p.id) ? ' (logged)' : '')).join(', ') || 'nothing scheduled');
  });
  const labSummary = [
    labs?.apoB != null && 'ApoB ' + labs.apoB + ' mg/dL',
    labs?.hba1c != null && 'HbA1c ' + labs.hba1c + '%',
    labs?.fastingGlucose != null && 'Fasting glucose ' + labs.fastingGlucose + ' mg/dL',
    labs?.vitaminD != null && 'Vitamin D ' + labs.vitaminD + ' ng/mL',
  ].filter(Boolean).join(' · ');
  const focus = training ? format(new Date(training.starts_at), 'HH:mm') + ' · ' + training.title : 'No training on your calendar today';
  const advice = [
    device && ['warning','low'].includes(user.readiness.status) && training
      ? 'Your sample recovery is below target. Keep the session easy and check how you feel.' : '',
    busyLunch ? 'Your noon meeting overlaps lunch. Set aside a break to review your midday pack.' : '',
    user.goals?.includes('Sleep Optimization') ? 'Protect a quiet wind-down before bed.' : '',
    user.goals?.includes('Longevity & Biomarker Optimization') && labSummary ? 'Bring your blood panel to your next review.' : '',
  ].filter(Boolean).join(' ');
  return { events, focus, advice, readings, slotSummary, labSummary, question };
}

export function coachContext(user: UserProfile) {
  const plan = planFor(user);
  return {
    profileSummary: user.demo ? 'Fictional profile. ' + plan.readings : 'Member-provided information only.',
    goals: user.goals ?? [],
    profileDetails: {
      today: plan.events.slice(0, 12).map(e => ({ at: format(new Date(e.starts_at), 'HH:mm'), kind: e.kind })),
      regimen: plan.slotSummary, biomarkers: plan.labSummary, missing: plan.question,
      medications: user.baselineDiagnostics?.medicalHistory?.medicationsPeptides,
      allergies: user.baselineDiagnostics?.medicalHistory?.allergies,
      sport: user.baselineDiagnostics?.sportsProfile?.primaryDiscipline,
    },
  };
}

export function localAnswer(user: UserProfile, prompt: string) {
  const p = planFor(user);
  const q = prompt.toLowerCase();
  if (/chest pain|trouble breathing|fainting|overdose/.test(q)) return 'For a possible emergency, call local emergency services now.';
  if (/dna|genes?|genetic|cyp1a2/.test(q)) return (user.geneticsNote || 'No genetic report on file.') + '. Review any results with a genetics professional before making changes. I cannot infer a supplement or dose from DNA.';
  if (/blood|lab|apob|hba1c|glucose|vitamin d/.test(q)) return p.labSummary
    ? p.labSummary + '. Ask your clinician how these compare with your previous panel and the lab’s reference ranges.'
    : 'No blood panel on file. You can add values in Intake if you want to review them.';
  if (/medication|interact|dose|dosage|peptide|pregnan|allerg/.test(q)) return 'Have a clinician or pharmacist check the ingredients against your medications and allergies before changing anything. ' + p.question;
  if (/calendar|schedule|agenda/.test(q)) return p.events.map(e => format(new Date(e.starts_at), 'HH:mm') + ' · ' + e.title).join('\n') || 'No events listed today.';
  if (/buy|order|shop|purchase|spend|refill|cost|budget/.test(q)) {
    const low = user.inventory.filter(i => scheduled(i) && !excludedProduct(user, i) && (i.daysRemaining ?? Infinity) <= 7);
    const last = user.orders?.[0];
    const spend = (user.orders ?? []).reduce((total,o) => total + o.total, 0);
    return [last && 'Total simulated spending $' + spend.toFixed(2) + '.', last && 'Last simulated order $' + last.total.toFixed(2) + ' · ' + last.items.map(i => i.quantity + ' × ' + i.name).join(', ') + '.',
      ...low.map(i => i.name + ' has ' + i.daysRemaining + ' days remaining.'),
      'Check stock and existing orders before reordering. No purchase required.', p.question].filter(Boolean).join(' ');
  }
  if (/pack|supplement|regimen|midday|ergogenic|take|recommend/.test(q)) return [...p.slotSummary, p.advice, p.question || 'These are existing items. Review changes with a clinician.'].filter(Boolean).join('\n');
  if (/today|plan|train|recovery|sleep|whoop|oura|hrv|heart|goal|profile|workout|readiness|performance|longevity/.test(q)) {
    return [user.goals?.join(' · '), p.readings || 'No wearable sample selected.', p.focus, p.advice, p.question].filter(Boolean).join('\n');
  }
  return 'I can summarize today’s plan, your packs, blood panel, DNA notes or orders. ' + p.question;
}

// Apply the same disclosed exclusions to ingredients, bundles and catalog items.
export function conflictsWithProfile(user: UserProfile, text: string) {
  const flags = (user.baselineDiagnostics?.medicalHistory?.allergies ?? []).join(' ');
  return (/fish|seafood/i.test(flags) && /fish|omega[\s-]*3|\bEPA\b|\bDHA\b/i.test(text))
    || (/dairy|milk|whey|casein/i.test(flags) && /whey|milk|casein|dairy/i.test(text))
    || (/caffeine|stimulant/i.test(flags) && /caffeine|green tea|stimulant/i.test(text));
}

export function excludedProduct(user: UserProfile, product: Product) {
  return conflictsWithProfile(user, [product.name, product.description].join(' '));
}

export function canPurchase(product: Product, user?: UserProfile) {
  if (user && excludedProduct(user, product)) return false;
  return product.riskLevel !== 'high' && product.category !== 'Peptide'
    && !['clinical_review', 'not_recommended'].includes(product.status)
    && !product.id.startsWith('supp-custom-') && (product.price ?? 0) > 0;
}
