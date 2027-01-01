// Made by Farbod Yekta.
// Harmonic Cymatics Studio - core mathematics, tuning, synthesis and export helpers.
// Pure TypeScript, no DOM dependency, so the same file is unit-tested under Node.

export interface Mode { m: number; n: number; name: string; }

/** Square-plate Chladni eigenfunction (superposition of degenerate modes).
 *  Coordinates x, y are normalized to [-1, 1] across the plate.
 *  psi = cos(n*pi*x) * cos(m*pi*y) - cos(m*pi*x) * cos(n*pi*y)
 */
export function chladni(x: number, y: number, m: number, n: number): number {
  return Math.cos(n * Math.PI * x) * Math.cos(m * Math.PI * y)
       - Math.cos(m * Math.PI * x) * Math.cos(n * Math.PI * y);
}

/** Gradient of psi, used to push grains down toward the nodal lines. */
export function chladniGradient(x: number, y: number, m: number, n: number): [number, number] {
  const P = Math.PI;
  const dpx = -n * P * Math.sin(n * P * x) * Math.cos(m * P * y) + m * P * Math.sin(m * P * x) * Math.cos(n * P * y);
  const dpy = -m * P * Math.cos(n * P * x) * Math.sin(m * P * y) + n * P * Math.cos(m * P * x) * Math.sin(n * P * y);
  return [dpx, dpy];
}

/** Approximate modal frequency of a free square plate: f ~ (m^2 + n^2).
 *  Anchored so that mode (1,2) sounds at the chosen reference pitch. */
export function modalFrequency(m: number, n: number, refHz = 110): number {
  return refHz * (m * m + n * n) / 5;
}

/** Inverse: nearest distinct mode pair for a driving frequency. */
export function nearestMode(freq: number, refHz = 110, maxN = 9): { m: number; n: number } {
  let best = { m: 1, n: 2 };
  let bestErr = Infinity;
  for (let m = 1; m <= maxN; m++) {
    for (let n = m + 1; n <= maxN; n++) {
      const f = modalFrequency(m, n, refHz);
      // compare in log-frequency (musical) space, folding octaves
      let ratio = freq / f;
      while (ratio > Math.SQRT2) ratio /= 2;
      while (ratio < Math.SQRT1_2) ratio *= 2;
      // octave-folded pitch error, with a tiny penalty for octave distance so exact matches win ties
      const err = Math.abs(Math.log2(ratio)) + 1e-3 * Math.abs(Math.log2(freq / f));
      if (err < bestErr - 1e-9) { bestErr = err; best = { m, n }; }
    }
  }
  return best;
}

export const FREE_MODES: Mode[] = [
  { m: 1, n: 2, name: 'Fundamental Cross' },
  { m: 1, n: 3, name: 'Twin Bars' },
  { m: 2, n: 3, name: 'Diagonal Rosette' },
  { m: 1, n: 4, name: 'Triple Bands' },
  { m: 3, n: 4, name: 'Lattice' },
  { m: 2, n: 5, name: 'Star Window' },
  { m: 3, n: 5, name: 'Woven Knot' },
  { m: 4, n: 5, name: 'Fine Filigree' },
];

export type TuningName = 'equal' | 'just';
export type ScaleName = 'lydian' | 'majorPentatonic' | 'major' | 'dorian';

export const SCALES: Record<ScaleName, { label: string; steps: number[]; just: number[] }> = {
  lydian:          { label: 'Lydian',           steps: [0, 2, 4, 6, 7, 9, 11], just: [1, 9/8, 5/4, 45/32, 3/2, 5/3, 15/8] },
  majorPentatonic: { label: 'Major Pentatonic', steps: [0, 2, 4, 7, 9],        just: [1, 9/8, 5/4, 3/2, 5/3] },
  major:           { label: 'Ionian (Major)',   steps: [0, 2, 4, 5, 7, 9, 11], just: [1, 9/8, 5/4, 4/3, 3/2, 5/3, 15/8] },
  dorian:          { label: 'Dorian',           steps: [0, 2, 3, 5, 7, 9, 10], just: [1, 9/8, 6/5, 4/3, 3/2, 5/3, 9/5] },
};

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI note number to frequency. */
export function midiToFreq(midi: number, a4 = 440, tuning: TuningName = 'equal', tonicPc = 0, scale: ScaleName = 'lydian'): number {
  if (tuning === 'equal') return a4 * Math.pow(2, (midi - 69) / 12);
  // Just intonation: relate to the tonic in the same octave span.
  const tonicMidi = 60 + tonicPc; // C4 + tonic
  const def = SCALES[scale];
  const rel = midi - tonicMidi;
  const oct = Math.floor(rel / 12);
  const pc = ((rel % 12) + 12) % 12;
  let idx = def.steps.indexOf(pc);
  let ratio: number;
  if (idx >= 0) ratio = def.just[idx];
  else {
    // chromatic passing tone: nearest lower scale degree times 16/15
    let lower = 0;
    for (let i = 0; i < def.steps.length; i++) if (def.steps[i] < pc) lower = i;
    ratio = def.just[lower] * Math.pow(2, (pc - def.steps[lower]) / 12);
  }
  const tonicFreq = a4 * Math.pow(2, (tonicMidi - 69) / 12);
  return tonicFreq * ratio * Math.pow(2, oct);
}

export function noteName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

/** Chord built on a scale degree (0-based), stacked thirds within the scale. */
export function diatonicChord(degree: number, tonicMidi: number, scale: ScaleName, seventh = false): number[] {
  const steps = SCALES[scale].steps;
  const L = steps.length;
  const at = (d: number) => tonicMidi + 12 * Math.floor(d / L) + steps[((d % L) + L) % L];
  const out = [at(degree), at(degree + 2), at(degree + 4)];
  if (seventh) out.push(at(degree + 6));
  return out;
}

export interface ProgressionPreset { id: string; name: string; scale: ScaleName; degrees: number[]; mood: string; }

export const PROGRESSIONS: ProgressionPreset[] = [
  { id: 'lydian-rise', name: 'Lydian Ascent', scale: 'lydian', degrees: [0, 1, 4, 0], mood: 'Bright, floating, open' },
  { id: 'penta-dawn', name: 'Pentatonic Dawn', scale: 'majorPentatonic', degrees: [0, 3, 1, 4], mood: 'Clear and spacious' },
  { id: 'major-lift', name: 'Major Lift', scale: 'major', degrees: [0, 4, 5, 3], mood: 'Warm resolution' },
  { id: 'dorian-glow', name: 'Dorian Glow', scale: 'dorian', degrees: [0, 3, 0, 6], mood: 'Hopeful minor colour' },
];

/** Artistic colour correspondence: pitch class mapped around the colour wheel,
 *  anchored so C is red and the octave repeats the hue. Labelled as an artistic convention. */
export function pitchClassColor(pc: number): string {
  const hue = ((pc % 12) + 12) % 12 * 30;
  return 'hsl(' + hue.toFixed(0) + ', 78%, 58%)';
}

export const CHAKRA_BANDS = [
  { name: 'Root', note: 'C', color: '#d23b3b' },
  { name: 'Sacral', note: 'D', color: '#e8862f' },
  { name: 'Solar Plexus', note: 'E', color: '#e8c93a' },
  { name: 'Heart', note: 'F', color: '#3fae62' },
  { name: 'Throat', note: 'G', color: '#3a86d6' },
  { name: 'Third Eye', note: 'A', color: '#4b4fb5' },
  { name: 'Crown', note: 'B', color: '#8d55c4' },
];

export interface OvertoneMix { partials: number[]; } // amplitudes for partials 1..8

/** Render a mono buffer of additive tones with a soft attack/release envelope. */
export function renderAdditive(
  freqs: number[], seconds: number, sampleRate: number, mix: number[], gain = 0.22,
): Float32Array {
  const n = Math.max(1, Math.floor(seconds * sampleRate));
  const out = new Float32Array(n);
  const attack = Math.min(n / 4, Math.floor(0.04 * sampleRate));
  const release = Math.min(n / 3, Math.floor(0.25 * sampleRate));
  const norm = mix.reduce((a, b) => a + Math.abs(b), 0) || 1;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let s = 0;
    for (const f of freqs) {
      for (let h = 0; h < mix.length; h++) {
        const pf = f * (h + 1);
        if (pf < sampleRate / 2) s += mix[h] * Math.sin(2 * Math.PI * pf * t);
      }
    }
    let env = 1;
    if (i < attack) env = i / attack;
    if (i > n - release) env = Math.min(env, (n - i) / release);
    out[i] = (s / norm / Math.max(1, freqs.length)) * gain * env * freqs.length ** 0.5;
  }
  return out;
}

/** Encode mono float samples as 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = 44 + samples.length * 2;
  const buf = new ArrayBuffer(bytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, bytes - 8, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Uint8Array(buf);
}

export interface Preset {
  name: string;
  m: number;
  n: number;
  visual: 'gold' | 'ink' | 'spectrum';
  a4: 440 | 432;
  tuning: TuningName;
  scale: ScaleName;
  tonic: number;
  bpm: number;
  overtones: number[];
}

export function validatePreset(p: unknown): p is Preset {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
  return typeof o.name === 'string' && o.name.length > 0 && o.name.length <= 60
    && int(o.m, 1, 12) && int(o.n, 1, 12) && o.m !== o.n
    && ['gold', 'ink', 'spectrum'].includes(String(o.visual))
    && (o.a4 === 440 || o.a4 === 432)
    && ['equal', 'just'].includes(String(o.tuning))
    && Object.keys(SCALES).includes(String(o.scale))
    && int(o.tonic, 0, 11)
    && typeof o.bpm === 'number' && o.bpm >= 30 && o.bpm <= 120
    && Array.isArray(o.overtones) && o.overtones.length === 8 && o.overtones.every((x) => typeof x === 'number' && x >= 0 && x <= 1);
}
