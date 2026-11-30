// Sample bank: audio files from the Samples folder, decoded once and shared by every engine
// (the live one and the offline WAV renderer).
import { api } from './api.js';
import { loadFont, projectFontNames } from './soundfont.js';

const bank = new Map();     // name -> { name, buf, rev, peaks, duration, channels, sampleRate }
const loading = new Map();  // name -> Promise
let decodeCtx = null;

export const AUDIO_EXT = ['.wav', '.mp3', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.webm', '.opus'];
export function setDecodeContext(ctx) { decodeCtx = ctx; }
export function isAudioFile(name) { return AUDIO_EXT.some(e => String(name).toLowerCase().endsWith(e)); }

export function getSample(name, reversed) {
  const e = bank.get(name);
  if (!e) return null;
  if (!reversed) return e.buf;
  if (!e.rev) {
    const b = e.buf, ctx = decodeCtx || new OfflineAudioContext(1, 1, b.sampleRate);
    const r = ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) r.getChannelData(c).set(b.getChannelData(c).slice().reverse());
    e.rev = r;
  }
  return e.rev;
}
export function sampleInfo(name) { return bank.get(name) || null; }

// Decode bytes into the bank (normalised to a 0.9 peak so every sample starts at a sensible level).
export async function addSampleBytes(name, arrayBuffer) {
  const ctx = decodeCtx || new OfflineAudioContext(2, 1, 44100);
  const buf = await ctx.decodeAudioData(arrayBuffer);
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; } }
  if (peak > 0) { const k = 0.9 / peak; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; } }
  const e = { name, buf, rev: null, peaks: computePeaks(buf, 800), duration: buf.duration, channels: buf.numberOfChannels, sampleRate: buf.sampleRate };
  bank.set(name, e);
  return e;
}

export async function loadSample(name) {
  if (!name) return null;
  if (bank.has(name)) return bank.get(name);
  if (loading.has(name)) return loading.get(name);
  const p = (async () => addSampleBytes(name, await api.sampleData(name)))();
  loading.set(name, p);
  try { return await p; } finally { loading.delete(name); }
}

export function projectSampleNames(project) {
  const names = new Set();
  for (const ch of project.channels || []) {
    const i = ch.inst || {};
    if ((i.wave === 'sample' || i.wave2 === 'sample') && i.sample) names.add(i.sample);
  }
  return [...names];
}
// Loads every audio sample and SoundFont a project uses. Returns the names that could not be loaded.
export async function ensureProjectSamples(project) {
  const missing = [];
  await Promise.all([
    ...projectSampleNames(project).map(n => loadSample(n).catch(() => { missing.push(n); })),
    ...projectFontNames(project).map(n => loadFont(n).catch(() => { missing.push(n); })),
  ]);
  return missing;
}

function computePeaks(buf, n) {
  const len = buf.length, step = Math.max(1, Math.floor(len / n)), out = new Float32Array(n * 2);
  const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    let mn = 0, mx = 0;
    const a = i * step, b = Math.min(len, a + step);
    for (const d of chans) for (let j = a; j < b; j += 4) { const v = d[j]; if (v < mn) mn = v; if (v > mx) mx = v; }
    out[i * 2] = mn; out[i * 2 + 1] = mx;
  }
  return out;
}

// Pitch detection (YIN) on the loudest part of the sample. Returns { midi, root, cents, hz, confidence } or null.
export function detectPitch(buf, fromFrac = 0, toFrac = 1) {
  const sr = buf.sampleRate;
  const a0 = Math.floor(fromFrac * buf.length), a1 = Math.floor(toFrac * buf.length);
  const mono = new Float32Array(a1 - a0);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i] += d[a0 + i] / buf.numberOfChannels; }
  const N = 2048, hop = 1024, tauMin = Math.floor(sr / 1600), tauMax = Math.min(Math.floor(sr / 40), N - 1);
  // rank frames by energy, analyse the loudest ones
  const frames = [];
  for (let s = 0; s + N + tauMax < mono.length; s += hop) {
    let e = 0; for (let i = 0; i < N; i += 4) e += mono[s + i] * mono[s + i];
    frames.push([e, s]);
  }
  if (!frames.length) return null;
  frames.sort((x, y) => y[0] - x[0]);
  const picks = frames.slice(0, Math.min(24, frames.length));
  const results = [];
  const d = new Float32Array(tauMax + 1);
  for (const [, s] of picks) {
    for (let tau = 1; tau <= tauMax; tau++) { let sum = 0; for (let j = 0; j < N; j++) { const v = mono[s + j] - mono[s + j + tau]; sum += v * v; } d[tau] = sum; }
    let run = 0; const cm = new Float32Array(tauMax + 1); cm[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; cm[tau] = run > 0 ? d[tau] * tau / run : 1; }
    let best = -1;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (cm[tau] < 0.15) { while (tau + 1 < tauMax && cm[tau + 1] < cm[tau]) tau++; best = tau; break; }
    }
    if (best < 0) { let mi = tauMin; for (let tau = tauMin; tau < tauMax; tau++) if (cm[tau] < cm[mi]) mi = tau; if (cm[mi] < 0.35) best = mi; }
    if (best < 1) continue;
    const y0 = cm[best - 1], y1 = cm[best], y2 = cm[best + 1] ?? y1;
    const den = y0 - 2 * y1 + y2, shift = den ? 0.5 * (y0 - y2) / den : 0;
    results.push({ hz: sr / (best + shift), q: 1 - y1 });
  }
  if (results.length < 3) return null;
  // Works for single notes and for phrases: every note of a recording shares the same tuning offset,
  // so first find the cents offset most frames agree on, then the most common note.
  const midis = results.map(r => 69 + 12 * Math.log2(r.hz / 440));
  const centsOf = m => (((m * 100) % 100) + 150) % 100 - 50; // -50..50 from the nearest semitone
  const dist = (a, b) => { const d = Math.abs(a - b) % 100; return Math.min(d, 100 - d); };
  let bestC = 0, bestN = -1;
  for (let c = -50; c < 50; c++) { const n = midis.filter(m => dist(centsOf(m), c) <= 12).length; if (n > bestN) { bestN = n; bestC = c; } }
  const inl = midis.filter(m => dist(centsOf(m), bestC) <= 12);
  // circular mean of the inlier offsets
  let sx = 0, sy = 0; for (const m of inl) { const a = centsOf(m) / 100 * 2 * Math.PI; sx += Math.cos(a); sy += Math.sin(a); }
  const cents = Math.round(Math.atan2(sy, sx) / (2 * Math.PI) * 100);
  const counts = new Map();
  for (const m of inl) { const n = Math.round(m - cents / 100); counts.set(n, (counts.get(n) || 0) + 1); }
  const root = [...counts.entries()].sort((x, y) => y[1] - x[1])[0][0];
  const notes = counts.size;
  return { midi: root + cents / 100, root, cents, hz: 440 * Math.pow(2, (root + cents / 100 - 69) / 12), confidence: inl.length / midis.length, notes };
}
