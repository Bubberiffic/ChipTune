// Project model, defaults, and the empty-project template.
import { makeInst, presetInfo, DEFAULT_INST } from './presets.js';

export const PROJECT_VERSION = 1;

export function noteNum(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error('bad note ' + name);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  return 12 * (Number(m[3]) + 1) + base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function noteName(p) { return NAMES[p % 12] + (Math.floor(p / 12) - 1); }
export const isBlack = p => [1, 3, 6, 8, 10].includes(p % 12);
export const KEY_NAMES = NAMES;
export const SCALES = {
  none: { label: 'OFF', steps: null },
  major: { label: 'MAJOR', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'MINOR', steps: [0, 2, 3, 5, 7, 8, 10] },
  harmonic: { label: 'HARMONIC MINOR', steps: [0, 2, 3, 5, 7, 8, 11] },
  dorian: { label: 'DORIAN', steps: [0, 2, 3, 5, 7, 9, 10] },
  mixolydian: { label: 'MIXOLYDIAN', steps: [0, 2, 4, 5, 7, 9, 10] },
  majpent: { label: 'MAJOR PENTATONIC', steps: [0, 2, 4, 7, 9] },
  minpent: { label: 'MINOR PENTATONIC', steps: [0, 3, 5, 7, 10] },
  blues: { label: 'BLUES', steps: [0, 3, 5, 6, 7, 10] },
};
export function inScale(project, p) {
  const sc = SCALES[project.scale]?.steps;
  return !sc || sc.includes(((p - (project.scaleKey || 0)) % 12 + 12) % 12);
}
export function nearestInScale(project, p) {
  if (inScale(project, p)) return p;
  for (let d = 1; d < 12; d++) { if (inScale(project, p - d)) return p - d; if (inScale(project, p + d)) return p + d; }
  return p;
}

export function uid(project, prefix) { project.nextId = (project.nextId || 1) + 1; return prefix + project.nextId; }

export function addChannel(project, presetName, name) {
  const info = presetInfo(presetName) || {};
  const ch = {
    id: uid(project, 'c'),
    name: name || presetName,
    color: info.color ?? project.channels.length % 8,
    inst: makeInst(presetName),
    vol: 0.8, pan: 0, mute: false, solo: false,
    stepPitch: info.stepPitch ?? 60,
  };
  project.channels.push(ch);
  return ch;
}

export function addPattern(project, name, bars = 1) {
  const pat = { id: uid(project, 'p'), name: name || ('Pattern ' + (project.patterns.length + 1)), bars, notes: {} };
  project.patterns.push(pat);
  return pat;
}

export function blankProject(name = 'Untitled') {
  return {
    version: PROJECT_VERSION, name, bpm: 120, swing: 0, masterVol: 0.8, reverbDecay: 3.2, reverbWet: 0.8,
    transpose: 0, tune: 0, scaleKey: 0, scale: 'none',
    channels: [], patterns: [], playlist: { tracks: 8, clips: [] }, nextId: 1,
  };
}

export function newProject() {
  const p = blankProject();
  addChannel(p, 'Pulse 25%', 'Lead');
  addChannel(p, 'NES Triangle Bass', 'Bass');
  addChannel(p, 'Chip Kick', 'Kick');
  addChannel(p, 'Noise Snare', 'Snare');
  addChannel(p, 'Noise Hat', 'Hat');
  addPattern(p, 'Pattern 1', 1);
  return p;
}

export function normalizeProject(p) {
  const d = blankProject(p.name || 'Untitled');
  const out = { ...d, ...p };
  out.playlist = { ...d.playlist, ...(p.playlist || {}) };
  out.playlist.clips = (out.playlist.clips || []).filter(c => c && c.pat);
  out.channels = (p.channels || []).map(c => ({
    vol: 0.8, pan: 0, mute: false, solo: false, stepPitch: 60, color: 0, ...c,
    inst: { ...structuredClone(DEFAULT_INST), ...(c.inst || {}) },
  }));
  out.patterns = (p.patterns || []).map(pt => ({ bars: 1, notes: {}, ...pt }));
  if (!out.patterns.length) addPattern(out, 'Pattern 1', 1);
  let maxId = 1;
  for (const x of [...out.channels, ...out.patterns]) { const n = parseInt(String(x.id).slice(1), 10); if (n > maxId) maxId = n; }
  out.nextId = Math.max(out.nextId || 1, maxId);
  return out;
}

// Built-in project templates. The empty project is always here; the demo songs live in
// demos.js, which only some builds include (main.js adds them to this list when present).
export const TEMPLATES = [
  { name: 'Empty chip project', desc: 'Lead, bass and three chip drums. Blank pattern.', make: newProject },
];
