import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProfilePlan } from '../src/lib/packGen';
import { demoProfile, isSamplePouch, memberProfile, packsFor } from '../src/lib/plan';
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

/** Nothing on this profile earns a specific pick: no goals, no sport, no persona, no labs. */
function blank(): UserProfile {
  const u = sprinter();
  u.goals = [];
  u.lifestylePersona = 'Recreational Maintenance';
  u.baselineDiagnostics = {
    sportsProfile: { primaryDiscipline: '', weeklyHours: 0, zone2WeeklyHours: 0, activeInjuries: [] },
    medicalHistory: { chronicConditions: [], medicationsPeptides: [], allergies: [], familyHistory: [] },
  };
  return u;
}

test('packGen — every pack holds exactly five ingredients, deterministically, without cross-slot fillers', () => {
  const a = buildProfilePlan(sprinter());
  const b = buildProfilePlan(sprinter());
  assert.deepEqual(a.packs.map((p) => p.ingredients.length), [5, 5, 5], 'five per pack, as the owner set it');
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'the same profile always builds the same packs');
  const midday = a.packs[1].ingredients.map((i) => i.name);
  assert.match(midday.join(', '), /Creatine monohydrate/, 'a sprint profile gets creatine at midday');
  assert.match(midday.join(', '), /Beta-alanine/, '…and beta-alanine for buffering');
  const pm = a.packs[2].ingredients.map((i) => i.name).join(' ');
  assert.match(pm, /Magnesium glycinate/, 'the sleep goal anchors the evening pack');
  for (const pack of a.packs) {
    assert.equal(new Set(pack.ingredients.map((i) => i.name)).size, 5, 'no ingredient appears twice in a pack');
    for (const ingredient of pack.ingredients) {
      assert.ok(ingredient.why.length > 15, `every ingredient explains itself: ${ingredient.name}`);
      assert.ok(!/\d+\s?(mg|mcg|g|iu)\b/i.test(ingredient.why), `no doses in the reasoning: ${ingredient.name}`);
      assert.ok(!/peptide/i.test(ingredient.name), `no peptides in the packs: ${ingredient.name}`);
    }
    assert.match(pack.product.name, /^KEEL SAMPLE /, 'sample packs are labelled');
  }
  assert.match(a.packs[1].ingredients.find((i) => i.name === 'Creatine monohydrate')!.why, /sprint/, 'a profile-driven pick points at the profile fact');
});

test('packGen — allergies remove ingredients, the reasons keep pointing at the profile, and the pack stays at five', () => {
  const u = sprinter();
  u.baselineDiagnostics = {
    ...u.baselineDiagnostics,
    medicalHistory: { chronicConditions: [], medicationsPeptides: [], allergies: ['Fish allergy', 'Caffeine sensitivity'], familyHistory: [] },
  };
  const plan = buildProfilePlan(u);
  const names = plan.packs.flatMap((p) => p.ingredients.map((i) => i.name)).join(' ');
  assert.doesNotMatch(names, /Omega-3|Green tea/, 'a fish or caffeine sensitivity removes those ingredients');
  assert.deepEqual(plan.packs.map((p) => p.ingredients.length), [5, 5, 5], 'five after the removal');
  const am = plan.packs[0].ingredients.map((i) => i.name).join(' ');
  assert.doesNotMatch(am, /Creatine|Taurine|Magnesium glycinate|L-Theanine/, 'the replacement comes from the same time of day');
  assert.doesNotMatch(plan.packs.map((p) => p.product.description).join(' '), /Omega-3|Green tea/, 'the product description follows the profile too');
});

test('packGen — a profile with no goals, sport or labs still gets five per pack, each labelled as a general pick', () => {
  const plan = buildProfilePlan(blank());
  assert.deepEqual(plan.packs.map((p) => p.ingredients.length), [5, 5, 5]);
  for (const pack of plan.packs) {
    for (const ingredient of pack.ingredients) {
      assert.match(ingredient.why, /\(a general pick\)$/, `nothing is dressed up as personal: ${ingredient.name}`);
    }
  }
  const allergic = blank();
  allergic.baselineDiagnostics = { ...allergic.baselineDiagnostics, medicalHistory: { chronicConditions: [], medicationsPeptides: [], allergies: ['Fish allergy', 'Caffeine sensitivity', 'Dairy allergy'], familyHistory: [] } };
  assert.deepEqual(buildProfilePlan(allergic).packs.map((p) => p.ingredients.length), [5, 5, 5], '…even with three sensitivities on file');
});

test('packGen — training guidance and store picks follow the profile, peptides stay gated', () => {
  const plan = buildProfilePlan(sprinter());
  assert.match(plan.training, /Sprinter base/i);
  assert.ok(plan.beyond.length >= 1 && plan.beyond.length <= 3);
  for (const b of plan.beyond) assert.equal(b.product.category !== 'Peptide', true, 'beyond-picks are never peptides');
  assert.match(plan.peptideNote, /clinician-gated/);
  assert.doesNotMatch(plan.peptideNote, /\d+\s?mg/i);
  const [am] = buildProfilePlan(sprinter()).packs;
  assert.equal(am.product.name.split(' · ')[1].split(', ').length + Number((am.product.name.match(/\+ (\d) more/) ?? [0, 0])[1]), 5, 'the pack name states the five ingredients without a confusing extra "+"');
});

test('regimen packs — a member keeps everything bought for a time of day, before and after a reload; a demo pouch is the whole pack', () => {
  const pouch = (id: string) => ({ id, name: 'KEEL SAMPLE AM · Electrolyte complex, Vitamin D3 + K2, B-Complex + 2 more', description: 'Sample pack built from your profile: Electrolyte complex',
    category: 'Nutrition' as const, status: 'owned' as const, riskLevel: 'low' as const, price: 19, timing: 'AM' });
  const extra = { id: 'supp-coq10-pqq', name: 'Cellular Ubiquinol CoQ10 + PQQ', description: 'store item', category: 'Nutrition' as const, status: 'owned' as const, riskLevel: 'low' as const, price: 52, timing: 'Morning' };
  assert.ok(isSamplePouch(pouch('sample-am')) && isSamplePouch(pouch('custom-7')), 'a pouch is recognised in the session and under its saved name');
  assert.equal(isSamplePouch(extra), false, 'a store item is not a pouch');
  const inSession = memberProfile('m1', null);
  inSession.inventory = [pouch('sample-am'), extra];
  const afterReload = memberProfile('m1', null);
  afterReload.inventory = [pouch('custom-7'), extra];
  const [a] = packsFor(inSession);
  const [b] = packsFor(afterReload);
  assert.equal(a.items.length, 2, 'the store item bought for the same time of day stays in the member’s pack');
  assert.equal(b.items.length, 2, '…and it is the same after a reload');
  assert.equal(a.product.price, b.product.price, 'the pack reads the same before and after a reload');
  const demo = demoProfile(SYNTHETIC_USERS[0]);
  demo.inventory = [pouch('sample-am'), extra];
  const [d] = packsFor(demo);
  assert.equal(d.items.length, 1, 'on the demo profiles the purchased pouch is the pack');
  assert.equal(d.product.id, 'sample-am');
});
