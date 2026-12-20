/**
 * Layout invariants that a compiler cannot see. A `before:absolute` helper enlarges a button's touch
 * area only when the button itself is positioned; on an unpositioned button the pseudo-element is
 * anchored to the nearest positioned ancestor — an invisible layer over the whole panel that swallows
 * every click below it. That happened once on the chat panel, so it is pinned here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sourceOf = (file: string) => readFileSync(new URL(file, root), 'utf8');
const anchored = (classList: string) => classList.split(/\s+/).includes('relative');

for (const file of ['src/components/KeelChat.tsx', 'src/components/CommandCenter.tsx']) {
  test(`${file}: every touch-area helper (before:absolute) sits on a positioned element`, () => {
    const source = sourceOf(file);
    const shared = /const BUTTON = '([^']+)'/.exec(source);
    assert.ok(shared, 'shared button class present');
    if (/cn\(BUTTON, '[^']*before:absolute/.test(source)) {
      assert.ok(anchored(shared![1]), 'BUTTON must carry `relative` when a helper is merged into it');
    }
    // Literal class names that carry the helper must carry their anchor in the same string.
    for (const literal of source.match(/className="[^"]*before:absolute[^"]*"/g) ?? []) {
      assert.ok(anchored(/className="([^"]*)"/.exec(literal)![1]), `unanchored helper: ${literal.slice(0, 80)}`);
    }
  });
}

test('src/App.tsx: literal touch-area helpers are anchored', () => {
  const literals = sourceOf('src/App.tsx').match(/className="[^"]*before:absolute[^"]*"/g) ?? [];
  assert.ok(literals.length > 0, 'helpers exist');
  for (const literal of literals) assert.ok(anchored(/className="([^"]*)"/.exec(literal)![1]), `unanchored helper: ${literal.slice(0, 90)}`);
});
