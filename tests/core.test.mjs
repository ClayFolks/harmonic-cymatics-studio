// Made by Farbod Yekta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as E from '../web/engine.js';
const require = createRequire(import.meta.url);
const License = require('../web/license-core.js');

test('Chladni nodal lines: psi vanishes on the diagonal x = y when m != n? check symmetry', () => {
  // psi(x, y) = -psi(y, x) when m and n swap roles; psi(x, x) = 0 always.
  for (const [m, n] of [[1, 2], [2, 3], [3, 5]]) {
    for (const x of [-0.8, -0.2, 0.4, 0.9]) assert.ok(Math.abs(E.chladni(x, x, m, n)) < 1e-12);
  }
});

test('mode (m, n) equals negative of (n, m)', () => {
  assert.ok(Math.abs(E.chladni(0.2, 0.7, 2, 3) + E.chladni(0.2, 0.7, 3, 2)) < 1e-12);
});

test('tuning', () => {
  assert.ok(Math.abs(E.midiToFreq(69, 440) - 440) < 1e-9);
  assert.ok(Math.abs(E.midiToFreq(69, 432) - 432) < 1e-9);
  const c4 = E.midiToFreq(60, 440, 'just', 0, 'lydian');
  const e4 = E.midiToFreq(64, 440, 'just', 0, 'lydian');
  assert.ok(Math.abs(e4 / c4 - 1.25) < 1e-9, 'just major third is 5/4');
  const fs4 = E.midiToFreq(66, 440, 'just', 0, 'lydian');
  assert.ok(Math.abs(fs4 / c4 - 45 / 32) < 1e-9, 'Lydian fourth is 45/32');
});

test('modal frequency anchor and nearest mode', () => {
  assert.equal(E.modalFrequency(1, 2, 110), 110);
  const nm = E.nearestMode(E.modalFrequency(3, 5, 110), 110);
  assert.deepEqual(nm, { m: 3, n: 5 });
});

test('diatonic chords', () => {
  assert.deepEqual(E.diatonicChord(0, 60, 'lydian'), [60, 64, 67]);
  assert.deepEqual(E.diatonicChord(1, 60, 'lydian'), [62, 66, 69]);
});

test('WAV header', () => {
  const s = E.renderAdditive([220], 0.5, 44100, [1, 0.5]);
  const w = E.encodeWav(s, 44100);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...w.slice(8, 12)), 'WAVE');
  assert.equal(w.length, 44 + s.length * 2);
});

test('preset validation', () => {
  const p = { name: 'A', m: 2, n: 3, visual: 'gold', a4: 432, tuning: 'just', scale: 'lydian', tonic: 0, bpm: 60, overtones: [1, 0, 0, 0, 0, 0, 0, 0] };
  assert.ok(E.validatePreset(p));
  assert.ok(!E.validatePreset({ ...p, m: 3, n: 3 }));
  assert.ok(!E.validatePreset({ ...p, a4: 415 }));
});

test('license keys', () => {
  const unissued = License.buildKey('HCS', 'ABCDEFGH');
  assert.ok(!License.validate(unissued, 'harmonic-cymatics-studio').ok);
  assert.ok(License.validate(License.buildKey('ALL', 'ABCDEFGH'), 'harmonic-cymatics-studio').ok);
  const all = License.buildKey('ALL', 'ABCDEFGH');
  assert.ok(!License.validate(all.slice(0, -1) + (all.endsWith('A') ? 'B' : 'A'), 'harmonic-cymatics-studio').ok);
});
