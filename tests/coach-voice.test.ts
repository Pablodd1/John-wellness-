import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The coach speaks voice-source replies aloud: the system prompt must carry the spoken-style
// instruction (short, warm, spoken), and only when the turn came from the microphone.
test('coach — voice replies get the spoken-style instruction, scoped to source voice', () => {
  const src = readFileSync(new URL('../api/coach.js', import.meta.url), 'utf8');
  assert.match(src, /if \(source === 'voice'\) \{[\s\S]*?read aloud[\s\S]*?two or three short sentences[\s\S]*?\n  \}/);
});
