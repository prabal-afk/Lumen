import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaybackClock } from '../../public/js/clock.js';
import { rng } from './helpers.js';

const make = () => {
  let t = 0;
  const clock = new PlaybackClock(() => t);
  return { clock, at: (ms) => (t = ms) };
};

test('runs on its own between reports', () => {
  const { clock, at } = make();
  clock.snap(10_000, true);
  at(2_500);
  assert.equal(Math.round(clock.pos()), 12_500);
});

test('a paused clock stays still', () => {
  const { clock, at } = make();
  clock.snap(5_000, false);
  at(9_000);
  assert.equal(clock.pos(), 5_000);
});

test('a seek or a new song snaps straight to the new position', () => {
  const { clock, at } = make();
  clock.snap(10_000, true);
  at(2_000);
  clock.observe(52_000, true, 80); // jumped 40 seconds
  assert.ok(Math.abs(clock.pos() - 52_040) < 5, 'half the round trip is added');
});

test('pausing from another device snaps too', () => {
  const { clock, at } = make();
  clock.snap(10_000, true);
  at(1_000);
  clock.observe(11_050, false, 60);
  assert.equal(clock.playing, false);
  const frozen = clock.pos();
  at(5_000);
  assert.equal(clock.pos(), frozen);
});

test('a small correction glides in instead of jumping', () => {
  const { clock, at } = make();
  clock.snap(0, true);
  at(2_000);
  const before = clock.pos();
  clock.observe(2_400, true, 0); // Spotify says we are 400 ms behind
  assert.ok(Math.abs(clock.pos() - before) < 5, 'no visible jump at the moment of correction');
  at(3_300); // after the glide has finished
  assert.ok(clock.pos() > 3_300 + 100, 'it has moved towards what Spotify reported');
});

test('a report that took too long is ignored', () => {
  const { clock, at } = make();
  clock.snap(0, true);
  at(2_000);
  clock.observe(2_600, true, 2_000);
  assert.ok(Math.abs(clock.pos() - 2_000) < 5);
});

// Feed the clock noisy reports for two minutes and watch how smoothly it moves.
function simulate({ noise = 0, stale = 0 }) {
  const { clock, at } = make();
  const r = rng();
  clock.snap(0, true);
  let nextPoll = 2_000;
  let last = 0;
  let maxStep = 0;
  let maxErr = 0;
  for (let t = 0; t < 120_000; t += 16) {
    at(t);
    if (t >= nextPoll) {
      let reading = t + r.gauss() * noise;
      if (stale && Math.round(t / 2000) % stale === 0) reading -= 900;
      clock.observe(reading, true, 60 + r.next() * 120);
      nextPoll += 2_000;
    }
    const p = clock.pos();
    if (t > 0) maxStep = Math.max(maxStep, Math.abs(p - last - 16));
    if (t > 12_000) maxErr = Math.max(maxErr, Math.abs(p - t));
    last = p;
  }
  return { maxStep, maxErr };
}

test('noisy reports never make the lyrics jump', () => {
  const { maxStep } = simulate({ noise: 250 });
  assert.ok(maxStep < 8, `largest unexpected movement in one frame was ${maxStep.toFixed(1)} ms`);
});

test('stale reports do not drag it far off', () => {
  const { maxStep, maxErr } = simulate({ noise: 250, stale: 5 });
  assert.ok(maxStep < 8, `jump of ${maxStep.toFixed(1)} ms`);
  assert.ok(maxErr < 500, `error reached ${maxErr.toFixed(0)} ms`);
});
