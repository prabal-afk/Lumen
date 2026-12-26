import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emojiFor } from '../../public/js/emoji.js';

test('finds the emoji for plain keywords', () => {
  assert.equal(emojiFor('paper'), '📰');
  assert.equal(emojiFor('plane'), '✈️');
  assert.equal(emojiFor('rain'), '🌧️');
  assert.equal(emojiFor('fire'), '🔥');
});

test('understands plurals and word endings', () => {
  assert.equal(emojiFor('hearts'), '❤️');
  assert.equal(emojiFor('kisses'), '💋');
  assert.equal(emojiFor('burning'), '🔥');
  assert.equal(emojiFor('dancing'), '💃');
  assert.equal(emojiFor('stars'), '⭐');
  assert.equal(emojiFor('loved'), '❤️');
});

test('ignores case and punctuation', () => {
  assert.equal(emojiFor('Rain,'), '🌧️');
  assert.equal(emojiFor('FIRE!'), '🔥');
});

test('everyday little words never get a sticker', () => {
  for (const w of ['the', 'and', 'you', 'into', 'are', 'my', 'a', 'I', 'was', 'with', 'this', 'that', 'for', 'but', '', '...']) {
    assert.equal(emojiFor(w), '', `"${w}" should have no emoji`);
  }
});

// Read the dictionary straight from the source, so the tests check what really ships.
const source = readFileSync(new URL('../../public/js/emoji.js', import.meta.url), 'utf8');
const groups = [...source.matchAll(/\['([^']+)',\s*'([^']+)'\]/g)].map((m) => ({ emoji: m[1], words: m[2].split(' ') }));

test('the dictionary was read correctly', () => {
  assert.ok(groups.length > 100, `${groups.length} groups`);
});

test('every listed word finds an emoji', () => {
  for (const g of groups) for (const w of g.words) assert.notEqual(emojiFor(w), '', `"${w}"`);
});

// Windows 10 can't draw emoji added after version 12, and would show an empty box instead.
const TOO_NEW = [[0x1fa96, 0x1faff], [0x1f972, 0x1f972], [0x1f977, 0x1f979], [0x1f9cc, 0x1f9cc], [0x1f90c, 0x1f90c], [0x1f9ac, 0x1f9ad], [0x1f9cb, 0x1f9cb], [0x1f6d6, 0x1f6d7], [0x1f6dd, 0x1f6df], [0x1f6fb, 0x1f6fc], [0x1f7f0, 0x1f7f0]];
test('no emoji is too new for Windows 10', () => {
  for (const g of groups) {
    for (const ch of g.emoji) {
      const cp = ch.codePointAt(0);
      for (const [lo, hi] of TOO_NEW) assert.ok(cp < lo || cp > hi, `${g.emoji} (U+${cp.toString(16)}) needs a newer emoji set`);
    }
  }
});

test('a word is not listed under two different emoji by accident', () => {
  const seen = new Map();
  const clashes = [];
  for (const g of groups) for (const w of g.words) {
    if (seen.has(w) && seen.get(w) !== g.emoji) clashes.push(`${w}: ${seen.get(w)} / ${g.emoji}`);
    seen.set(w, g.emoji);
  }
  // "keys" is deliberately both a key and a piano; the first listing wins. Anything else is a mistake.
  assert.deepEqual(clashes.filter((c) => !c.startsWith('keys:')), []);
});
