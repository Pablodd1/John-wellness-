import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_PRODUCTS, SYNTHETIC_USERS } from '../src/data';
import { computeMatch } from '../src/lib/matchScore';

const byId = (id: string) => MOCK_PRODUCTS.find((p) => p.id === id)!;
const alex = SYNTHETIC_USERS.find((u) => u.id === 'u1')!;
const sarah = SYNTHETIC_USERS.find((u) => u.id === 'u2')!;
const david = SYNTHETIC_USERS.find((u) => u.id === 'u4')!;

test('stated goals rank products, for demo characters and members alike', () => {
  const nootropic = computeMatch(byId('p5'), david);
  assert.ok(nootropic.reasons.includes('Matches your goal: cognitive enhancement'));
  assert.ok(computeMatch(byId('p2'), alex).reasons.includes('Matches your goal: sleep optimization'));
  assert.equal(computeMatch(byId('p5'), sarah).reasons.some((r) => r.startsWith('Matches your goal')), false);
});

test('a lifestyle label alone never adds points or a reason', () => {
  const calm = { ...sarah, lifestylePersona: 'Recreational Maintenance' as const, goals: [] };
  const labelled = { ...calm, lifestylePersona: 'High-Stress Executive / Zero-Time' as const };
  for (const product of MOCK_PRODUCTS) {
    const result = computeMatch(product, labelled);
    assert.equal(result.reasons.some((r) => /profile|persona|executive/i.test(r)), false, product.id);
    assert.equal(result.score, computeMatch(product, calm).score, `${product.id} scored differently because of a label`);
  }
  assert.equal(computeMatch(byId('p5'), labelled).score, 56);   // base 50 + grade-A evidence, nothing for the label
});

test('a sensitivity the visitor flagged outranks goals', () => {
  const whey = byId('p1');
  const flagged = computeMatch(whey, david);                       // David flagged a lactose sensitivity
  const unflagged = computeMatch(whey, { ...david, baselineDiagnostics: { ...david.baselineDiagnostics!, medicalHistory: { ...david.baselineDiagnostics!.medicalHistory, allergies: ['None'] } } });
  assert.match(flagged.reasons[0], /dairy sensitivity/);
  assert.ok(flagged.score < unflagged.score - 20);
});

test('restricted items sink to the bottom and say why', () => {
  const peptide = computeMatch(byId('p3'), alex);
  assert.ok(peptide.reasons.includes('Available only after clinician review'));
  assert.ok(peptide.reasons.includes('Higher-risk compound — available only through clinician review'));
  assert.ok(peptide.score <= 25);
});

test('consented shopping interest is always worth less than one stated goal', () => {
  const heavy = { categories: [{ category: 'Recovery', score: 40, views: 12, carts: 6, orders: 3 }], events: 21 };
  const withInterest = computeMatch(byId('p2'), { ...sarah, goals: [] }, heavy);
  const withGoal = computeMatch(byId('p2'), { ...sarah, goals: ['Sleep Optimization'] }, null);
  const plain = computeMatch(byId('p2'), { ...sarah, goals: [] }, null);
  assert.ok(withInterest.score - plain.score <= 8);
  assert.equal(withGoal.score - plain.score, 12);
  assert.ok(withInterest.score < withGoal.score);
});

test('the same input always gives the same score', () => {
  assert.deepEqual(computeMatch(byId('p6'), alex), computeMatch(byId('p6'), alex));
});
