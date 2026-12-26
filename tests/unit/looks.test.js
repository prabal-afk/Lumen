import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_KEYS, sanitize, diff, pick, encodeLook, decodeLook, cleanName, loadLooks, saveLooks } from '../../public/js/looks.js';
import { installStorage } from './helpers.js';

const num = (min, max) => (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};
const enm = (list) => (v) => (typeof v === 'string' && list.includes(v) ? v : undefined);
const schema = {
  view: enm(['pop', 'lines', 'fisheye']),
  size: num(0.7, 2),
  font: enm(['bricolage', 'playfair']),
  emoji: enm(['on', 'off']),
  custom: (v) => (Array.isArray(v) && v.length === 4 && v.every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? v : undefined),
};
const defaults = { view: 'pop', size: 1, font: 'bricolage', emoji: 'on', custom: ['#111111', '#222222', '#333333', '#444444'] };
const look = { view: 'lines', size: 1.4, font: 'playfair', emoji: 'off', custom: ['#ff0000', '#00ff00', '#0000ff', '#ffff00'] };
const rejects = async (input) => {
  try {
    await decodeLook(input);
    return false;
  } catch {
    return true;
  }
};

test('a look survives being turned into a code and back', async () => {
  const code = await encodeLook('Late night', diff(look, defaults));
  assert.match(code, /^L[12]\.[A-Za-z0-9_-]+$/);
  const back = await decodeLook(code);
  assert.equal(back.name, 'Late night');
  const got = sanitize(back.values, schema);
  for (const k of Object.keys(look)) assert.deepEqual(got[k], look[k], k);
});

test('codes are short enough to paste anywhere', async () => {
  const code = await encodeLook('x', diff(look, defaults));
  assert.ok(code.length < 400, `${code.length} characters`);
});

test('a full link works as well as a bare code', async () => {
  const code = await encodeLook('From a link', { view: 'lines' });
  assert.equal((await decodeLook(`https://example.com/?demo&look=${code}&x=1`)).name, 'From a link');
});

test('diff keeps only what changed', () => {
  assert.deepEqual(Object.keys(diff({ view: 'pop', size: 1.4 }, defaults)), ['size']);
});

test('broken or hostile codes are refused', async () => {
  for (const bad of ['', 'hello world', 'L9.abc', 'L2.', 'L1.' + 'A'.repeat(5000), 'L2.AAAA', 'L1.' + Buffer.from('not json').toString('base64url')]) {
    assert.ok(await rejects(bad), `should reject: ${bad.slice(0, 20)}`);
  }
});

test('plain (uncompressed) codes still decode', async () => {
  const plain = 'L1.' + Buffer.from(JSON.stringify({ n: 'Plain', v: { view: 'lines' } })).toString('base64url');
  assert.equal((await decodeLook(plain)).values.view, 'lines');
});

test('sanitize drops invalid values, clamps numbers and ignores unknown settings', () => {
  const evil = sanitize({ view: 'pop; alert(1)', size: 99, font: '__proto__', custom: ['red', 'blue', 'x', 'y'], emoji: { toString: () => 'on' }, nope: 1 }, schema);
  assert.equal('view' in evil, false);
  assert.equal('font' in evil, false);
  assert.equal('custom' in evil, false);
  assert.equal('emoji' in evil, false, 'objects pretending to be strings are not accepted');
  assert.equal('nope' in evil, false);
  assert.equal(evil.size, 2, 'numbers are clamped into range');
});

test('sanitize never pollutes prototypes', () => {
  sanitize(JSON.parse('{"__proto__": {"polluted": true}, "view": "pop"}'), schema);
  assert.equal({}.polluted, undefined);
});

test('names lose control characters and angle brackets and are capped', () => {
  assert.equal(cleanName('<b>Hi</b>\u0000 there'), 'bHi/b there');
  assert.equal(cleanName('x'.repeat(100)).length, 40);
  assert.equal(cleanName(null), '');
});

test('pick takes exactly the settings a look is made of', () => {
  const cfg = Object.fromEntries(LOOK_KEYS.map((k) => [k, k]).concat([['contrast', 'high'], ['tlang', 'es']]));
  const p = pick(cfg);
  assert.deepEqual(Object.keys(p).sort(), [...LOOK_KEYS].sort());
  assert.equal('contrast' in p, false, 'personal settings are never part of a look');
});

test('saved looks are stored, filtered and capped', () => {
  installStorage();
  assert.deepEqual(loadLooks(), []);
  saveLooks([{ id: 'a', name: 'A', values: {} }, { nonsense: true }, null]);
  assert.deepEqual(loadLooks().map((l) => l.id), ['a']);
  saveLooks(Array.from({ length: 50 }, (_, i) => ({ id: `u${i}`, name: `L${i}`, values: {} })));
  assert.equal(loadLooks().length, 30);
  localStorage.setItem('lumen.looks', '{broken');
  assert.deepEqual(loadLooks(), []);
});
