import type { Product, UserProfile } from '../types';
import { interestBonus, type InterestProfile } from './interestScore';
import { canPurchase } from './plan';

/**
 * Transparent product-to-user match scoring.
 *
 * A deliberately simple, explainable rules engine — not a black-box "AI
 * score". Every point comes from one of the reasons listed below and the
 * reasons are shown to the visitor ("Why this?"), in priority order:
 *
 *   1. a sensitivity the visitor flagged themselves (allergies),
 *   2. the goals the visitor stated,
 *   3. whether the item can be bought at all,
 *   4. evidence quality and the data on file,
 *   5. consented shopping interest — always worth less than a stated goal.
 *
 * A lifestyle label never adds points on its own: a persona is not a need.
 * What a visitor paid never raises a price, infers wealth or promotes a
 * treatment. The same input always produces the same score.
 */

export type MatchResult = {
  score: number;
  reasons: string[];
};

const GOAL_CATEGORY_MAP: Record<string, string[]> = {
  'Joint & Tendon Recovery': ['Recovery'],
  'Muscle Growth & Strength': ['Nutrition'],
  'Fat Loss & Body Composition': ['Nutrition', 'Hydration'],
  'Sleep Optimization': ['Recovery'],
  'Cognitive Enhancement': ['Nootropic', 'Executive Stack'],
  'Longevity & Biomarker Optimization': ['Diagnostics'],
  'Energy & Mitochondria': ['Nutrition', 'Executive Stack'],
};

/** [matches a sensitivity the visitor entered, matches the product text, how it is described] */
const EXCLUSIONS: [RegExp, RegExp, string][] = [
  [/lactose|dairy|milk|whey|casein/i, /\bwhey\b|dairy|\bmilk\b|lactose|casein/i, 'a dairy sensitivity'],
  [/\bfish\b|shellfish|seafood/i, /\bomega-?3\b|fish oil|krill|cod liver/i, 'a fish or shellfish allergy'],
  [/caffeine|stimulant/i, /\bcaffeine\b|guarana|yerba|kola nut/i, 'a caffeine sensitivity'],
  [/\bsoy\b|lecithin/i, /\bsoy\b|lecithin/i, 'a soy allergy'],
  [/gluten|celiac|wheat/i, /\bgluten\b|wheat|barley|\brye\b/i, 'a gluten sensitivity'],
  [/\bnut\b|peanut|almond|walnut/i, /\bnut\b|peanut|almond|walnut|cashew/i, 'a nut allergy'],
];

const GOAL_BONUS = 12;
const INTEREST_MAX_BONUS = 8;

export function computeMatch(product: Product, user: UserProfile, interests?: InterestProfile | null): MatchResult {
  const reasons: string[] = [];
  let score = 50;

  // 1) A sensitivity the visitor flagged themselves outranks everything else.
  const flags = user.baselineDiagnostics?.medicalHistory?.allergies ?? [];
  const text = `${product.name} ${product.description}`;
  const exclusion = EXCLUSIONS.find(([allergy]) => flags.some((flag) => allergy.test(flag)));
  if (exclusion && exclusion[1].test(text)) {
    score -= 30;
    reasons.push(`You flagged ${exclusion[2]} — check with your clinician`);
  }

  // 2) Stated goals
  const goals = Array.isArray(user.goals) ? user.goals : [];
  for (const goal of goals.slice(0, 2)) {
    if ((GOAL_CATEGORY_MAP[goal] ?? []).includes(product.category)) {
      score += GOAL_BONUS;
      reasons.push(`Matches your goal: ${goal.toLowerCase()}`);
    }
  }

  // 3) Can it be bought at all? Restricted items sink to the bottom instead of being hidden.
  if (!canPurchase(product)) {
    score -= 25;
    reasons.push('Available only after clinician review');
  }

  // 4) Evidence quality, and the data on file for diagnostics
  if (product.evidenceData?.grade === 'A') {
    score += 6;
    reasons.push('Grade-A human-trial evidence');
  }
  if (product.category === 'Diagnostics' && user.baselineDiagnostics) {
    score += 6;
    reasons.push('You have baseline data worth comparing against');
  }
  if (user.inventory.some((item) => item.id === product.id)) {
    reasons.push('Already in your regimen. Check stock before reordering.');
  }
  if (product.riskLevel === 'high') {
    score -= 20;
    reasons.push('Higher-risk compound — available only through clinician review');
  }

  // 5) Behavioral interest (consented own activity only; capped below one stated goal)
  const interest = interestBonus(interests ?? null, product.category);
  if (interest) {
    const bonus = Math.min(INTEREST_MAX_BONUS, interest.bonus);
    score += bonus;
    reasons.push(`${interest.reason.replace(/\+\d+$/, '')}+${bonus}`);
  }

  const clamped = Math.max(10, Math.min(97, Math.round(score)));
  return { score: clamped, reasons: reasons.slice(0, 5) };
}

export const GOAL_OPTIONS = Object.keys(GOAL_CATEGORY_MAP);
