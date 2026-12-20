/**
 * Text prepared for a speech engine. The conversation shows the readable
 * version; the voice reads this one: no markdown, times on a 12-hour clock,
 * units and abbreviations written the way a person says them.
 */

const ACRONYMS: [RegExp, string][] = [
  [/\bWHOOP\b/g, 'Whoop'],
  [/\bHRV\b/g, 'H R V'],
  [/\bVO2(?:[ -]?max)?\b/gi, 'V O two max'],
  [/\bApoB\b/g, 'Apo B'],
  [/\bHbA1c\b/g, 'H B A one c'],
  [/\bhs-CRP\b/g, 'H S C R P'],
  [/\bCYP1A2\b/g, 'C Y P one A two'],
  [/\bDEXA\b/g, 'D E X A'],
  [/\bAOSM\b/g, 'A O S M'],
  [/\bBPC-157\b/gi, 'B P C 157'],
  [/\bAM\b/g, 'A M'],
  [/\bPM\b/g, 'P M'],
  [/\bKEEL\b/g, 'Keel'],
];

export function clockWords(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? 'a.m.' : 'p.m.';
  return minute === 0 ? `${h12} ${suffix}` : `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function speechText(text: string): string {
  let s = String(text ?? '');
  // emojis and other pictographs never belong in speech
  s = s.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ');
  // markdown → plain sentences
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  s = s.replace(/(\*\*|__|~~|`)/g, '');
  s = s.replace(/^\s*[-•*]\s+/gm, '');
  s = s.replace(/_{1,2}([^_]+)_{1,2}/g, '$1');
  // symbols
  s = s.replace(/×/g, ' times ').replace(/&/g, ' and ').replace(/[–—]/g, ', ').replace(/#/g, 'order ');
  // times on a 24-hour clock → spoken 12-hour clock
  s = s.replace(/\b(\d{1,2}):(\d{2})\b/g, (_m, h, m) => clockWords(Number(h), Number(m)));
  // units
  s = s.replace(/(\d)\s*h\b/g, '$1 hours');
  s = s.replace(/(\d)\s*ms\b/g, '$1 milliseconds');
  s = s.replace(/(\d)\s*min\b/g, '$1 minutes');
  s = s.replace(/mg\/dL/g, 'milligrams per deciliter').replace(/ng\/mL/g, 'nanograms per milliliter')
    .replace(/mg\/L/g, 'milligrams per liter').replace(/pg\/mL/g, 'picograms per milliliter')
    .replace(/uIU\/mL/g, 'micro units per milliliter').replace(/mL\/kg\/min/g, 'milliliters per kilogram per minute');
  s = s.replace(/(\d)\s*%/g, '$1 percent');
  s = s.replace(/\bIU\b/g, 'I U');
  // acronyms and brand spellings
  for (const [re, out] of ACRONYMS) s = s.replace(re, out);
  // line breaks end sentences; collapse the leftovers (clock times like 6:30 must stay intact)
  s = s.replace(/\s*\n+\s*/g, '. ').replace(/·/g, ', ').replace(/\s+([.,;!?])(?=\s|$)/g, '$1')
    .replace(/\.\s+/g, '. ').replace(/,\s*,/g, ',').replace(/\.\s*\./g, '.');
  return s.replace(/\s{2,}/g, ' ').trim();
}
