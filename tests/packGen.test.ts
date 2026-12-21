import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProfilePlan } from '../src/lib/packGen';
import { demoProfile } from '../src/lib/plan';
import { SYNTHETIC_USERS } from '../src/data';
import type { UserProfile } from '../src/types';

function sprinter(): UserProfile {
  const u = demoProfile(SYNTHETIC_USERS.find((s) => s.id === 'u1')!);
  u.goals = ['Muscle Growth & Strength', 'Sleep Optimization'];
  u.baselineDiagnostics = {
    sportsProfile: { primaryDiscipline: '400 m sprint — targeting the world record', weeklyHours: 12, zone2WeeklyHours: 2, activeInjuries: [] },
    medicalHistory: { chronicConditions: [], medicationsPeptides: [], allergies: [], familyHistory: [] },
  };
  return u;
}

test('packGen — a sprinter gets three packs of exactly five ingredients, deterministically', () => {
  const a = buildProfilePlan(sprinter());
  const b = buildProfilePlan(sprinter());
  assert.deepEqual(a.packs.map((p) => p.ingredients.length), [5, 5, 5]);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'the same profile always builds the same packs');
  const midday = a.packs[1].ingredients.map((i) => i.name);
  assert.match(midday.join(', '), /Creatine monohydrate/, 'a sprint profile gets creatine at midday');
  assert.match(midday.join(', '), /Beta-alanine/, '…and beta-alanine for buffering');
  const pm = a.packs[2].ingredients.map((i) => i.name).join(' ');
  assert.match(pm, /Magnesium glycinate/, 'the sleep goal anchors the evening pack');
  for (const pack of a.packs) {
    for (const ingredient of pack.ingredients) {
      assert.ok(ingredient.why.length > 15, `every ingredient explains itself: ${ingredient.name}`);
      assert.ok(!/\d+\s?(mg|mcg|g|iu)\b/i.test(ingredient.why), `no doses in the reasoning: ${ingredient.name}`);
    }
    assert.match(pack.product.name, /^KEEL SAMPLE /, 'sample packs are labelled');
  }
});

test('packGen — allergies remove ingredients and the reasons keep pointing at the profile', () => {
  const u = sprinter();
  u.baselineDiagnostics = {
    ...u.baselineDiagnostics,
    medicalHistory: { chronicConditions: [], medicationsPeptides: [], allergies: ['Fish allergy', 'Caffeine sensitivity'], familyHistory: [] },
  };
  const plan = buildProfilePlan(u);
  const names = plan.packs.flatMap((p) => p.ingredients.map((i) => i.name)).join(' ');
  assert.doesNotMatch(names, /Omega-3|Green tea/, 'a fish or caffeine sensitivity removes those ingredients');
});

test('packGen — training guidance and store picks follow the profile, peptides stay gated', () => {
  const plan = buildProfilePlan(sprinter());
  assert.match(plan.training, /Sprinter base/i);
  assert.ok(plan.beyond.length >= 1 && plan.beyond.length <= 3);
  for (const b of plan.beyond) assert.equal(b.product.category !== 'Peptide', true, 'beyond-picks are never peptides');
  assert.match(plan.peptideNote, /clinician-gated/);
  assert.doesNotMatch(plan.peptideNote, /\d+\s?mg/i);
});
