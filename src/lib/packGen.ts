/**
 * The questionnaire → packs engine: turns what the profile knows into a sample
 * AM / Midday / PM plan, plus training guidance and store picks beyond the packs.
 *
 * Rules of the road (kept on purpose):
 *   - Up to 5 eligible ingredients per pack, SAMPLES until the OK Capsule formulary is connected —
 *     the label says so wherever they appear.
 *   - Only OK-Capsule-style ingredients (vitamins, minerals, herbs). No peptides,
 *     no prescription items, no doses anywhere.
 *   - Everything explains itself: every ingredient carries a "why" that points at
 *     the profile fact that put it there.
 *   - Known allergies/sensitivities remove ingredients (fish → no omega-3,
 *     caffeine → no green tea).
 */
import type { Product, UserProfile } from '../types';
import { MOCK_PRODUCTS } from '../data';
import { canPurchase, conflictsWithProfile, packsFor } from './plan';

export type PackSlot = 'AM' | 'Midday' | 'PM';
export type PackIngredient = { name: string; why: string; how: string };
export type SamplePack = { slot: PackSlot; name: string; price: number; ingredients: PackIngredient[]; product: Product };
export type ProfilePlan = { packs: SamplePack[]; training: string; beyond: { product: Product; why: string }[]; peptideNote: string };

type Ingredient = {
  name: string;
  slots: PackSlot[];
  priority: number;
  when: (u: UserProfile) => boolean;
  why: (u: UserProfile) => string;
  how: string;
  avoid?: RegExp;
};

const hasGoal = (u: UserProfile, re: RegExp) => (u.goals ?? []).some((g) => re.test(g));
const sport = (u: UserProfile) => (u.baselineDiagnostics?.sportsProfile?.primaryDiscipline ?? '');
const allergies = (u: UserProfile) => (u.baselineDiagnostics?.medicalHistory?.allergies ?? []).join(' ');
const labs = (u: UserProfile) => u.baselineDiagnostics?.bloodwork;

const POOL: Ingredient[] = [
  // ---------- AM ----------
  { name: 'Electrolyte complex (sodium + potassium + magnesium)', slots: ['AM'], priority: 8,
    when: (u) => /sprint|run|triathlon|endurance|cycl|swim|soccer|football|basket|track|athlet/i.test(sport(u)) || (u.baselineDiagnostics?.sportsProfile?.weeklyHours ?? 0) >= 8,
    why: (u) => `you log ${u.baselineDiagnostics?.sportsProfile?.weeklyHours ?? 8}+ training hours a week as a ${ (u.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'athlete').replace(/^i am an? /i, '') } — morning hydration matters`,
    how: 'in your first glass of water' },
  { name: 'Vitamin D3 + K2', slots: ['AM'], priority: 7,
    when: () => true,
    why: (u) => { const d = labs(u)?.vitaminD; return d != null && d < 30 ? `your panel shows vitamin D at ${d} ng/mL — most people are low` : 'bone, immune and muscle support — most people run low'; },
    how: 'with breakfast (fat helps absorption)' },
  { name: 'B-Complex (methylated)', slots: ['AM'], priority: 6,
    when: (u) => hasGoal(u, /Energy & Mitochondria|Cognitive/) || /executive|stress|busy/i.test(u.lifestylePersona ?? ''),
    why: (u) => hasGoal(u, /Energy & Mitochondria/) ? 'your goal is Energy & Mitochondria' : 'energy metabolism on demanding days',
    how: 'with breakfast' },
  { name: 'Omega-3 (EPA/DHA)', slots: ['AM'], priority: 6,
    when: (u) => !/fish|shellfish|seafood/i.test(allergies(u)),
    why: () => 'heart, brain and recovery support with strong human evidence',
    how: 'with breakfast', avoid: /fish|shellfish|seafood/i },
  { name: 'Curcumin phytosome', slots: ['AM'], priority: 5,
    when: (u) => /joint|tendon/i.test((u.goals ?? []).join(' ')) || /sprint|track|run|lift|crossfit/i.test(sport(u)),
    why: (u) => `joint and tendon support for a ${(u.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'training').toLowerCase()} workload`,
    how: 'with breakfast (take with food)' },
  { name: 'Vitamin C', slots: ['AM'], priority: 4,
    when: (u) => hasGoal(u, /Immune|Longevity/),
    why: () => 'general immune and collagen support',
    how: 'with breakfast' },

  // ---------- Midday ----------
  { name: 'Creatine monohydrate', slots: ['Midday'], priority: 9,
    when: (u) => hasGoal(u, /Muscle|Strength|Fat Loss/) || /sprint|track|lift|strength|crossfit|football|basket|soccer|run/i.test(sport(u)),
    why: (u) => `the most studied aid for strength and power — a natural fit for a ${(u.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'training').toLowerCase()}`,
    how: 'any consistent time; with your midday meal' },
  { name: 'Beta-alanine', slots: ['Midday'], priority: 7,
    when: (u) => /sprint|400|track|swim|row|cycl|endurance|hiit/i.test(sport(u)),
    why: (u) => `muscle buffering for high-intensity efforts like yours (${(u.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'intervals').toLowerCase()})`,
    how: 'with lunch' },
  { name: 'Zinc + copper (balanced)', slots: ['Midday'], priority: 5,
    when: (u) => hasGoal(u, /Muscle|Longevity|Energy/),
    why: () => 'immune and recovery support in a balanced pair',
    how: 'with lunch' },
  { name: 'Green tea extract (low caffeine)', slots: ['Midday'], priority: 4,
    when: (u) => !/caffeine|stimulant/i.test(allergies(u)) && hasGoal(u, /Fat Loss|Energy/),
    why: (u) => `gentle metabolic support for your ${hasGoal(u, /Fat Loss/) ? 'body-composition' : 'energy'} goal`,
    how: 'with lunch, not late', avoid: /caffeine|stimulant/i },
  { name: 'CoQ10 (ubiquinol)', slots: ['Midday'], priority: 4,
    when: (u) => hasGoal(u, /Energy & Mitochondria|Longevity/) || /endurance|triathlon|cycl|run/i.test(sport(u)),
    why: () => 'mitochondrial support — the energy side of endurance work',
    how: 'with lunch (fat helps absorption)' },

  { name: 'Taurine', slots: ['Midday'], priority: 4,
    when: (u) => /\w/.test(sport(u)),
    why: (u) => `recovery and exercise support for a ${(u.baselineDiagnostics?.sportsProfile?.primaryDiscipline || 'training').toLowerCase()} schedule`,
    how: 'with lunch' },

  // ---------- PM ----------
  { name: 'Magnesium glycinate', slots: ['PM'], priority: 9,
    when: () => true,
    why: (u) => hasGoal(u, /Sleep Optimization/) ? 'your goal is Sleep Optimization — the classic evening mineral' : 'evening relaxation and recovery support',
    how: '30–60 minutes before bed' },
  { name: 'Ashwagandha (root extract)', slots: ['PM'], priority: 6,
    when: (u) => hasGoal(u, /Sleep|Recovery|Cognitive/) || /executive|stress|busy/i.test(u.lifestylePersona ?? ''),
    why: (u) => hasGoal(u, /Sleep Optimization/) ? 'evening calm for your sleep goal' : 'stress-support herb for demanding days',
    how: 'with your evening meal' },
  { name: 'L-Theanine', slots: ['PM'], priority: 5,
    when: (u) => hasGoal(u, /Sleep Optimization|Cognitive/),
    why: (u) => `smooths the evening wind-down for your ${hasGoal(u, /Sleep/) ? 'sleep' : 'focus-and-calm'} goal`,
    how: '30–60 minutes before bed' },
  { name: 'Glycine', slots: ['PM'], priority: 5,
    when: (u) => hasGoal(u, /Sleep Optimization/),
    why: () => 'a simple amino acid studied around sleep quality',
    how: 'just before bed' },
  { name: 'Apigenin (chamomile extract)', slots: ['PM'], priority: 4,
    when: (u) => hasGoal(u, /Sleep|Recovery/),
    why: () => 'the calm compound chamomile is known for',
    how: 'with your evening wind-down' },
];

const PRICE_BY_SLOT: Record<PackSlot, number> = { AM: 19, Midday: 24, PM: 21 };

const GOAL_TO_BEYOND: [RegExp, string, string][] = [
  [/Muscle|Strength|Fat Loss/, 'p1', 'whey protein fits a strength or body-composition goal — the store version, not part of the pouches'],
  [/Energy & Mitochondria/, 'supp-coq10-pqq', 'ubiquinol CoQ10 supports the energy side of your goal'],
  [/Longevity|Cognitive/, 'supp-citrus-bergamot', 'citrus bergamot is a popular pick for cholesterol markers — worth discussing with your clinician'],
  [/Sleep|Recovery|Joint/, 'supp-omega3-triglyceride', 'an omega-3 softgel as a store item — the packs carry it as a pouch instead'],
];

/** Deterministic: the same profile always yields the same packs. */
export function buildProfilePlan(user: UserProfile): ProfilePlan {
  const chosen = POOL
    .filter((i) => !i.avoid || !i.avoid.test(allergies(user)))
    .filter((i) => !conflictsWithProfile(user, i.name) && i.when(user))
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
  const packs: SamplePack[] = (['AM', 'Midday', 'PM'] as PackSlot[]).map((slot) => {
    const picked = chosen.filter((i) => i.slots.includes(slot)).slice(0, 5);
    const ingredients = picked.slice(0, 5).map((i) => ({ name: i.name, why: i.why(user), how: i.how }));
    const price = ingredients.length ? PRICE_BY_SLOT[slot] : 0;
    const product: Product = {
      id: 'sample-' + slot.toLowerCase(),
      name: 'KEEL SAMPLE ' + slot.toUpperCase() + ' · ' + ingredients.map((i) => i.name.split(' (')[0]).slice(0, 3).join(' + ') + (ingredients.length > 3 ? ' +' + (ingredients.length - 3) : ''),
      description: 'Sample pack built from your profile: ' + ingredients.map((i) => i.name).join(', '),
      category: 'Nutrition', status: 'recommended', riskLevel: 'low', timing: slot,
      price, dailyDosage: '1 pack daily',
    };
    return { slot, name: product.name, price, ingredients, product };
  });

  const discipline = (user.baselineDiagnostics?.sportsProfile?.primaryDiscipline || '').toLowerCase();
  const training = /sprint|400|track|100|200/.test(discipline)
    ? 'Sprinter base: 2–3 speed/acceleration sessions and 1 tempo day a week, 2 strength days, and keep easy days genuinely easy. Freshness matters most the week before timing.'
    : /triathlon|endurance|cycl|swim|run(?!.*sprint)|marathon/.test(discipline)
      ? 'Endurance base: mostly easy Zone 2 volume with one quality interval day a week; fuel the long days.'
      : /lift|strength|crossfit|power/.test(discipline)
        ? 'Strength base: 3–4 loaded sessions a week, add reps before weight, and sleep like it is part of training.'
        : 'General base: about 150 minutes of moderate movement a week plus 2 strength days.';

  const beyond = GOAL_TO_BEYOND.filter(([re]) => hasGoal(user, re)).slice(0, 3).flatMap(([re, id, why]) => {
    const inPack = packs.flatMap(p => p.ingredients).some(i =>
      (id === 'supp-omega3-triglyceride' && i.name.startsWith('Omega-3')) ||
      (id === 'supp-coq10-pqq' && i.name.startsWith('CoQ10')));
    if (inPack) return [];
    const product = MOCK_PRODUCTS.find((p) => p.id === id);
    return product && canPurchase(product, user) ? [{ product, why: `${product.name}: ${why}` }] : [];
  });

  const peptideNote = 'Peptides are clinician-gated and excluded from sample packs. Discuss medical questions with a licensed clinician.';

  return { packs, training, beyond, peptideNote };
}

/** Rebuild the buyable list from the current profile before reordering. */
export function orderCatalog(user: UserProfile, catalog: Product[] = MOCK_PRODUCTS) {
  return [...catalog, ...packsFor(user).map(p => p.product).filter(p => !p.id.startsWith('sample-')), ...buildProfilePlan(user).packs.map(p => p.product)]
    .filter(product => canPurchase(product, user));
}
