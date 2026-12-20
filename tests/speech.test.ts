import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockWords, speechText } from '../src/lib/speech';

test('24-hour clock times are spoken on a 12-hour clock', () => {
  assert.equal(clockWords(18, 30), '6:30 p.m.');
  assert.equal(clockWords(9, 0), '9 a.m.');
  assert.equal(clockWords(12, 30), '12:30 p.m.');
  assert.equal(clockWords(0, 15), '12:15 a.m.');
  const s = speechText('Ride at 18:30, clinician review 09:00, noon meeting 12:30');
  assert.ok(s.includes('6:30 p.m.'));
  assert.ok(s.includes('9 a.m.'));
  assert.ok(s.includes('12:30 p.m.'));
  assert.doesNotMatch(s, /\b(?:[01]?\d|2[0-3]):[0-5]\d\b(?!\s*[ap]\.m\.)/);
});

test('units and percentages are spelled out the way a person says them', () => {
  const s = speechText('6.2 h sleep, HRV 45 ms, 45 min ride, 33% logged, ApoB 65 mg/dL, Vitamin D 75 ng/mL');
  assert.ok(s.includes('6.2 hours'));
  assert.ok(s.includes('H R V 45 milliseconds'));
  assert.ok(s.includes('45 minutes'));
  assert.ok(s.includes('33 percent'));
  assert.ok(s.includes('Apo B 65 milligrams per deciliter'));
  assert.ok(s.includes('75 nanograms per milliliter'));
});

test('abbreviations that engines misread are expanded', () => {
  const s = speechText('HbA1c 4.9%, CYP1A2 report, DEXA scan, KEEL AM pack and KEEL PM pack, VO2 max');
  assert.ok(s.includes('H B A one c 4.9 percent'));
  assert.ok(s.includes('C Y P one A two'));
  assert.ok(s.includes('D E X A'));
  assert.ok(s.includes('Keel A M pack'));
  assert.ok(s.includes('Keel P M pack'));
  assert.ok(s.includes('V O two max'));
});

test('markdown, emoji and symbols never reach the speaker', () => {
  assert.equal(speechText('**Logged.** 1 of 3 items'), 'Logged. 1 of 3 items');
  assert.equal(speechText('[Profile](/profile) & [Cart](/cart)'), 'Profile and Cart');
  assert.equal(speechText('🎙️ Voice note'), 'Voice note');
  assert.ok(speechText('2 × KEEL AM').includes('2 times'));
  assert.ok(speechText('#KEL-1002').includes('order KEL-1002'));
  assert.equal(speechText('- one\n- two'), 'one. two');
  assert.equal(speechText('$99.84 total'), '$99.84 total');
});

test('spacing is cleaned around punctuation and line breaks end sentences', () => {
  assert.equal(speechText('Done . Next step'), 'Done. Next step');
  assert.equal(speechText('KEEL AM · $28.00'), 'Keel A M, $28.00');
  assert.equal(speechText('Line one\nLine two'), 'Line one. Line two');
  assert.equal(speechText('   '), '');
});
