// Project model, defaults, and built-in templates (original compositions).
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

// ---------- template helpers ----------
// "E5:0:6 D5:6:2" -> notes (name:start:len[:vel])
function seq(str, vel = 0.8) {
  return str.trim().split(/\s+/).map(tok => {
    const [n, s, l, v] = tok.split(':');
    return { s: +s, l: +l, p: noteNum(n), v: v ? +v : vel };
  });
}
function chords(list, vel = 0.7) {
  const out = [];
  for (const [s, l, names] of list) for (const n of names.split(' ')) out.push({ s, l, p: noteNum(n), v: vel });
  return out;
}
function steps(pitch, positions, vel = 0.85, len = 1) {
  return positions.map(x => Array.isArray(x) ? { s: x[0], l: len, p: pitch, v: x[1] } : { s: x, l: len, p: pitch, v: vel });
}
function pat(project, name, bars, map) {
  const p = addPattern(project, name, bars);
  for (const [ch, notes] of map) p.notes[ch.id] = (p.notes[ch.id] || []).concat(notes);
  return p;
}
const clip = (project, p, bar, track) => project.playlist.clips.push({ pat: p.id, bar, track });

// ---------- Template 1: slow, lonely throne-room piece (original) ----------
function lonelyThrone() {
  const pr = blankProject('Lonely Throne (demo)');
  pr.bpm = 76; pr.reverbDecay = 4.2; pr.reverbWet = 0.9;
  const lead = addChannel(pr, 'Lonely King Lead', 'Lonely Lead');
  const box = addChannel(pr, 'Golden Music Box', 'Music Box');
  const pad = addChannel(pr, 'Flower Pad', 'Pad');
  const bass = addChannel(pr, 'NES Triangle Bass', 'Bass');
  const beat = addChannel(pr, 'Heartbeat Kick', 'Heartbeat');
  const bell = addChannel(pr, 'Church Bell', 'Bell');
  const timp = addChannel(pr, 'Timpani', 'Timpani');
  bass.vol = 0.5; box.vol = 0.7; lead.vol = 0.9;

  const progA = [['A3 C4 E4', 'A4 C5 E5', 'A2'], ['F3 A3 C4', 'F4 A4 C5', 'F2'], ['G3 C4 E4', 'G4 C5 E5', 'C2'], ['G3 B3 D4', 'G4 B4 D5', 'G2']];
  const progB = [['A3 C4 E4', 'A4 C5 E5', 'A2'], ['F3 A3 C4', 'F4 A4 C5', 'F2'], ['F3 A3 D4', 'F4 A4 D5', 'D2'], ['E3 G#3 B3', 'E4 G#4 B4', 'E2']];
  const build = prog => {
    const padN = [], boxN = [], bassN = [];
    prog.forEach(([pv, bv, root], bar) => {
      const o = bar * 16;
      padN.push(...chords([[o, 16, pv]], 0.6));
      const tones = bv.split(' ').map(noteNum); tones.push(tones[0] + 12);
      [0, 1, 2, 3, 2, 1, 0, 1].forEach((ix, k) => boxN.push({ s: o + k * 2, l: 2, p: tones[ix], v: k === 0 ? 0.8 : 0.6 }));
      const r = noteNum(root);
      bassN.push({ s: o, l: 8, p: r, v: 0.8 }, { s: o + 8, l: 4, p: r + 12, v: 0.6 }, { s: o + 12, l: 4, p: r + 7, v: 0.6 });
    });
    return { padN, boxN, bassN };
  };
  const A = build(progA), B = build(progB);
  const padA = pat(pr, 'Pad + Bass A', 4, [[pad, A.padN], [bass, A.bassN]]);
  const padB = pat(pr, 'Pad + Bass B', 4, [[pad, B.padN], [bass, B.bassN]]);
  const boxA = pat(pr, 'Music Box A', 4, [[box, A.boxN]]);
  const boxB = pat(pr, 'Music Box B', 4, [[box, B.boxN]]);
  const hb = [];
  for (let b = 0; b < 4; b++) hb.push(...steps(noteNum('C2'), [[b * 16, 0.9], [b * 16 + 2, 0.55], [b * 16 + 8, 0.8], [b * 16 + 10, 0.5]]));
  const heart = pat(pr, 'Heartbeat', 4, [[beat, hb]]);
  const leadA = pat(pr, 'Lead A', 4, [[lead, seq('E5:0:6 D5:6:2 C5:8:4 B4:12:4 A4:16:8 C5:24:4 A4:28:4 G4:32:6 A4:38:2 C5:40:4 E5:44:4 D5:48:12 B4:60:4')]]);
  const leadB = pat(pr, 'Lead B', 4, [[lead, seq('E5:0:4 A5:4:4 G5:8:4 E5:12:4 F5:16:6 E5:22:2 C5:24:8 D5:32:4 F5:36:4 E5:40:4 D5:44:4 B4:48:8 G#4:56:8')]]);
  const ending = pat(pr, 'Ending', 2, [
    [pad, chords([[0, 32, 'A3 C4 E4']], 0.6)], [bass, seq('A2:0:32')],
    [bell, seq('A4:0:16 E5:0:16', 0.7)], [timp, seq('A2:0:4', 0.9)], [lead, seq('A4:0:24', 0.7)],
  ]);
  [[boxA, 0], [boxA, 4], [boxB, 8], [boxA, 12], [boxB, 16]].forEach(([p, b]) => clip(pr, p, b, 1));
  [[padA, 0], [padA, 4], [padB, 8], [padA, 12], [padB, 16]].forEach(([p, b]) => clip(pr, p, b, 2));
  [4, 8, 12, 16].forEach(b => clip(pr, heart, b, 3));
  [[leadA, 4], [leadB, 8], [leadA, 12], [leadB, 16]].forEach(([p, b]) => clip(pr, p, b, 0));
  clip(pr, ending, 20, 0);
  return pr;
}

// ---------- Template 2: fast, dramatic boss-battle piece (original) ----------
function finalShowdown() {
  const pr = blankProject('Final Showdown (demo)');
  pr.bpm = 150; pr.reverbDecay = 2.6; pr.reverbWet = 0.7;
  const lead = addChannel(pr, "King's Fury Lead", 'Fury Lead');
  const gtr = addChannel(pr, 'Power Chord', 'Guitar');
  const bass = addChannel(pr, 'Throne Bass', 'Bass');
  const brass = addChannel(pr, 'Royal Brass', 'Brass');
  const kick = addChannel(pr, 'Battle Kick', 'Kick');
  const snare = addChannel(pr, 'Battle Snare', 'Snare');
  const hat = addChannel(pr, 'Noise Hat', 'Hat');
  const crash = addChannel(pr, 'Crash Cymbal', 'Crash');
  const timp = addChannel(pr, 'Timpani', 'Timpani');
  const hit = addChannel(pr, 'Orchestra Hit', 'Orch Hit');
  const arp = addChannel(pr, 'Chip Arp Fifth', 'Arp');
  gtr.vol = 0.6; brass.vol = 1.0; arp.vol = 0.8; hat.vol = 0.9; bass.vol = 0.5;

  const roots = ['E', 'C', 'D', 'B'];
  const rootOct = (r, o) => noteNum(r + (r === 'B' ? o - 1 : o));
  const K = [], S = [], H = [], KI = [], HI = [], T = [];
  for (let b = 0; b < 4; b++) {
    const o = b * 16;
    K.push(...steps(kick.stepPitch, [o, o + 6, o + 8, o + 10]));
    if (b < 3) S.push(...steps(snare.stepPitch, [o + 4, o + 12]));
    else S.push(...steps(snare.stepPitch, [o + 4, [o + 12, 0.6], [o + 13, 0.7], [o + 14, 0.8], [o + 15, 0.95]]));
    for (let k = 0; k < 16; k += 2) H.push({ s: o + k, l: 1, p: hat.stepPitch, v: k % 4 === 0 ? 0.8 : 0.5 });
    KI.push(...steps(kick.stepPitch, [o, o + 8]));
    for (let k = 0; k < 16; k += 4) HI.push({ s: o + k, l: 1, p: hat.stepPitch, v: 0.6 });
  }
  T.push(...steps(noteNum('E2'), [[56, 0.5], [58, 0.6], [60, 0.75], [62, 0.95]]));
  const drums = pat(pr, 'Drums', 4, [[kick, K], [snare, S], [hat, H], [crash, steps(crash.stepPitch, [0], 0.8)]]);
  const drumsIntro = pat(pr, 'Drums Intro', 4, [[kick, KI], [hat, HI], [timp, T]]);

  const BN = [], GN = [], AN = [], BR = [];
  const brassV = ['E4 G4 B4', 'E4 G4 C5', 'F#4 A4 D5', 'F#4 B4 D#5'];
  roots.forEach((r, b) => {
    const o = b * 16;
    for (let k = 0; k < 16; k += 2) BN.push({ s: o + k, l: 2, p: rootOct(r, 2) + (k % 4 === 2 ? 12 : 0), v: k % 4 === 0 ? 0.85 : 0.65 });
    [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4]].forEach(([s, l]) => GN.push({ s: o + s, l, p: rootOct(r, 3), v: s === 0 ? 0.85 : 0.7 }));
    AN.push({ s: o, l: 16, p: rootOct(r, 4), v: 0.7 });
    BR.push(...chords([[o, 14, brassV[b]]], 0.7));
  });
  const bassP = pat(pr, 'Bass', 4, [[bass, BN]]);
  const gtrP = pat(pr, 'Guitar', 4, [[gtr, GN]]);
  const arpP = pat(pr, 'Arp', 4, [[arp, AN]]);
  const brassP = pat(pr, 'Brass', 4, [[brass, BR]]);
  const leadA = pat(pr, 'Lead A', 4, [[lead, seq('B4:0:4 E5:4:4 F#5:8:2 G5:10:6 G5:16:2 F#5:18:2 E5:20:4 B4:24:8 A4:32:4 D5:36:4 E5:40:2 F#5:42:6 D#5:48:8 F#5:56:4 B5:60:4')]]);
  const leadB = pat(pr, 'Lead B', 4, [[lead, seq('E5:0:2 G5:2:2 B5:4:8 A5:12:4 G5:16:4 E5:20:4 C5:24:4 E5:28:4 F#5:32:6 E5:38:2 D5:40:4 F#5:44:4 D#5:48:4 F#5:52:4 B5:56:8')]]);
  const hitP = pat(pr, 'Hit', 1, [[hit, chords([[0, 4, 'E4 G4 B4']], 0.9)], [timp, seq('E2:0:4', 0.95)], [crash, steps(crash.stepPitch, [0], 0.9)]]);

  [[leadA, 8], [leadB, 12], [leadA, 20], [leadB, 24]].forEach(([p, b]) => clip(pr, p, b, 0));
  [4, 16, 24].forEach(b => clip(pr, brassP, b, 1));
  [4, 8, 12, 16, 20, 24].forEach(b => clip(pr, gtrP, b, 2));
  [16, 20, 24].forEach(b => clip(pr, arpP, b, 3));
  [0, 4, 8, 12, 16, 20, 24].forEach(b => clip(pr, bassP, b, 4));
  clip(pr, drumsIntro, 0, 5);
  [4, 8, 12, 16, 20, 24].forEach(b => clip(pr, drums, b, 5));
  [4, 16, 28].forEach(b => clip(pr, hitP, b, 6));
  return pr;
}

export const TEMPLATES = [
  { name: 'Empty chip project', desc: 'Lead, bass and three chip drums. Blank pattern.', make: newProject },
  { name: 'Lonely Throne', desc: 'Slow and melancholic: music box, flower pad, lonely lead, heartbeat. (Throne-room style)', make: lonelyThrone },
  { name: 'Final Showdown', desc: 'Fast boss battle: fury lead, power chords, brass, timpani, orchestra hits. (Battle-king style)', make: finalShowdown },
];
