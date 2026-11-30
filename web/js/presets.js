// Instrument definitions. Every instrument is a flat object; presets override DEFAULT_INST.

export const WAVES = [
  { id: 'pulse12', label: '12%' },
  { id: 'pulse25', label: '25%' },
  { id: 'square', label: 'SQR' },
  { id: 'tri4', label: 'NES TRI' },
  { id: 'triangle', label: 'TRI' },
  { id: 'saw', label: 'SAW' },
  { id: 'sine', label: 'SINE' },
  { id: 'custom', label: 'WAVE' },
  { id: 'noise', label: 'NOISE' },
  { id: 'metal', label: 'METAL' },
  { id: 'sample', label: 'SAMPLE' },
  { id: 'soundfont', label: 'SOUNDFONT' },
];

const SINE_TABLE = Array.from({ length: 32 }, (_, i) => Math.round(7.5 + 7.5 * Math.sin((i / 32) * Math.PI * 2)));

export const DEFAULT_INST = {
  preset: 'Square 50%',
  wave: 'square',
  wave2: 'none', mix2: 0.5, semi2: 0, det2: 0,
  unison: 1, detune: 0,
  a: 0.004, d: 0.25, s: 0.7, r: 0.12, oneShot: false,
  gain: 0.4,
  filter: 'none', cutoff: 6000, q: 1, fenv: 0, fdecay: 0.3,
  vibDepth: 0, vibRate: 5.5, vibDelay: 0.2,
  pitchAmt: 0, pitchTime: 0.06, pitchLin: false, sweepMin: 0, tune: 0, transpose: 0,
  sample: '', sRoot: 60, sStart: 0, sEnd: 1, sLoop: false, sLoopStart: 0, sRev: false,
  sfFile: '', sfBank: 0, sfProgram: 0, sfEnv: true,
  arp: '', arpRate: 24,
  drive: 0, bits: 16, crush: 1,
  trem: 0, tremRate: 6,
  echo: 0, echoTime: 0.3, echoFb: 0.35,
  reverb: 0.1,
  table: SINE_TABLE,
};

// stepPitch = the note the step sequencer writes for this preset
export const PRESETS = [
  // ---------------- classic chip ----------------
  { cat: '8-BIT BASICS', name: 'Pulse 12.5%', color: 3, stepPitch: 72, p: { wave: 'pulse12', gain: 0.32, d: 0.15, s: 0.65, r: 0.06 } },
  { cat: '8-BIT BASICS', name: 'Pulse 25%', color: 3, stepPitch: 72, p: { wave: 'pulse25', gain: 0.32, d: 0.15, s: 0.65, r: 0.06 } },
  { cat: '8-BIT BASICS', name: 'Square 50%', color: 3, stepPitch: 72, p: { wave: 'square', gain: 0.3, d: 0.15, s: 0.65, r: 0.06 } },
  { cat: '8-BIT BASICS', name: 'NES Triangle Bass', color: 4, stepPitch: 48, p: { wave: 'tri4', gain: 0.5, a: 0.002, d: 0.1, s: 1, r: 0.03 } },
  { cat: '8-BIT BASICS', name: 'Saw Buzz', color: 2, stepPitch: 60, p: { wave: 'saw', gain: 0.26, d: 0.2, s: 0.7, r: 0.08, bits: 6 } },
  { cat: '8-BIT BASICS', name: 'Wave Bell', color: 5, stepPitch: 72, p: { wave: 'custom', gain: 0.45, a: 0.002, d: 0.6, s: 0.1, r: 0.3, reverb: 0.3,
      table: [8, 12, 14, 15, 15, 14, 12, 9, 6, 4, 3, 4, 6, 9, 11, 12, 11, 9, 6, 3, 1, 0, 0, 1, 3, 6, 8, 9, 9, 8, 7, 7] } },
  { cat: '8-BIT BASICS', name: 'Chip Arp Major', color: 1, stepPitch: 72, p: { wave: 'pulse25', gain: 0.28, arp: '0 4 7 12', arpRate: 30, s: 0.8 } },
  { cat: '8-BIT BASICS', name: 'Chip Arp Minor', color: 1, stepPitch: 72, p: { wave: 'pulse25', gain: 0.28, arp: '0 3 7 12', arpRate: 30, s: 0.8 } },
  { cat: '8-BIT BASICS', name: 'Chip Arp Fifth', color: 1, stepPitch: 72, p: { wave: 'pulse12', gain: 0.26, arp: '0 7 12', arpRate: 26, s: 0.8, echo: 0.2, echoTime: 0.2 } },
  { cat: '8-BIT BASICS', name: 'Crunch Lead', color: 0, stepPitch: 72, p: { wave: 'square', gain: 0.3, bits: 4, crush: 3, vibDepth: 20, vibDelay: 0.25 } },
  { cat: '8-BIT BASICS', name: 'Laser Zap', color: 6, stepPitch: 72, p: { wave: 'pulse25', gain: 0.3, oneShot: true, d: 0.25, pitchAmt: 24, pitchTime: 0.12 } },

  // ---------------- chip drums ----------------
  { cat: 'CHIP DRUMS', name: 'Chip Kick', color: 0, stepPitch: 48, p: { wave: 'tri4', gain: 0.9, oneShot: true, d: 0.18, pitchAmt: 30, pitchTime: 0.04 } },
  { cat: 'CHIP DRUMS', name: 'Noise Snare', color: 7, stepPitch: 64, p: { wave: 'noise', wave2: 'tri4', mix2: 0.45, semi2: -12, gain: 0.45, oneShot: true, d: 0.14, pitchAmt: 12, pitchTime: 0.03 } },
  { cat: 'CHIP DRUMS', name: 'Noise Hat', color: 7, stepPitch: 84, p: { wave: 'noise', gain: 0.38, oneShot: true, d: 0.04, filter: 'highpass', cutoff: 7000 } },
  { cat: 'CHIP DRUMS', name: 'Open Hat', color: 7, stepPitch: 84, p: { wave: 'noise', gain: 0.3, oneShot: true, d: 0.3, filter: 'highpass', cutoff: 6000 } },
  { cat: 'CHIP DRUMS', name: 'Metal Noise', color: 6, stepPitch: 72, p: { wave: 'metal', gain: 0.2, oneShot: true, d: 0.12 } },
  { cat: 'CHIP DRUMS', name: 'Chip Tom', color: 0, stepPitch: 55, p: { wave: 'tri4', gain: 0.7, oneShot: true, d: 0.25, pitchAmt: 12, pitchTime: 0.08 } },

  // ---------------- slow, lonely throne room ----------------
  { cat: 'THRONE ROOM', name: 'Lonely King Lead', color: 5, stepPitch: 72, p: {
      wave: 'triangle', wave2: 'pulse25', mix2: 0.22, semi2: 12, gain: 0.42, a: 0.05, d: 0.5, s: 0.75, r: 0.6,
      vibDepth: 16, vibRate: 4.8, vibDelay: 0.3, echo: 0.22, echoTime: 0.375, echoFb: 0.3, reverb: 0.55 } },
  { cat: 'THRONE ROOM', name: 'Golden Music Box', color: 1, stepPitch: 84, p: {
      wave: 'sine', wave2: 'tri4', mix2: 0.3, semi2: 24, gain: 0.4, a: 0.002, d: 1.3, s: 0, r: 0.8, oneShot: true,
      echo: 0.25, echoTime: 0.25, echoFb: 0.25, reverb: 0.5 } },
  { cat: 'THRONE ROOM', name: 'Flower Pad', color: 3, stepPitch: 60, p: {
      wave: 'pulse25', unison: 3, detune: 12, gain: 0.2, a: 0.7, d: 1.0, s: 0.85, r: 1.4,
      filter: 'lowpass', cutoff: 2000, q: 0.8, trem: 0.12, tremRate: 3, reverb: 0.65 } },
  { cat: 'THRONE ROOM', name: 'Cathedral Organ', color: 4, stepPitch: 60, p: {
      wave: 'square', wave2: 'square', mix2: 0.45, semi2: 12, gain: 0.22, a: 0.06, d: 0.3, s: 0.9, r: 0.5,
      filter: 'lowpass', cutoff: 3200, vibDepth: 6, vibRate: 5, vibDelay: 0.1, reverb: 0.6 } },
  { cat: 'THRONE ROOM', name: 'Tremolo Strings', color: 2, stepPitch: 60, p: {
      wave: 'saw', unison: 2, detune: 10, gain: 0.24, a: 0.18, d: 0.4, s: 0.85, r: 0.6,
      filter: 'lowpass', cutoff: 2600, trem: 0.55, tremRate: 9, reverb: 0.5 } },
  { cat: 'THRONE ROOM', name: 'Soft Piano', color: 6, stepPitch: 60, p: {
      wave: 'triangle', wave2: 'sine', mix2: 0.4, semi2: 12, gain: 0.5, a: 0.003, d: 1.6, s: 0.12, r: 0.7,
      filter: 'lowpass', cutoff: 2400, fenv: 1.6, fdecay: 0.35, reverb: 0.4 } },
  { cat: 'THRONE ROOM', name: 'Distant Choir', color: 5, stepPitch: 60, p: {
      wave: 'saw', unison: 3, detune: 16, gain: 0.2, a: 0.45, d: 0.6, s: 0.85, r: 1.0,
      filter: 'bandpass', cutoff: 950, q: 1.6, vibDepth: 10, vibRate: 4.5, vibDelay: 0.4, reverb: 0.75 } },
  { cat: 'THRONE ROOM', name: 'Heartbeat Kick', color: 0, stepPitch: 36, p: {
      wave: 'sine', gain: 0.85, oneShot: true, d: 0.35, pitchAmt: 14, pitchTime: 0.05, reverb: 0.3 } },
  { cat: 'THRONE ROOM', name: 'Church Bell', color: 1, stepPitch: 72, p: {
      wave: 'sine', wave2: 'sine', mix2: 0.45, semi2: 12, det2: 38, gain: 0.38, oneShot: true, a: 0.002, d: 2.6,
      echo: 0.1, reverb: 0.6 } },

  // ---------------- battle with the king ----------------
  { cat: 'BATTLE KING', name: "King's Fury Lead", color: 0, stepPitch: 72, p: {
      wave: 'square', wave2: 'saw', mix2: 0.4, det2: 7, gain: 0.26, a: 0.005, d: 0.3, s: 0.85, r: 0.12,
      filter: 'lowpass', cutoff: 5200, drive: 0.55, vibDepth: 24, vibRate: 6, vibDelay: 0.16, echo: 0.15, echoTime: 0.2, reverb: 0.25 } },
  { cat: 'BATTLE KING', name: 'Crunch Guitar', color: 2, stepPitch: 52, p: {
      wave: 'saw', unison: 3, detune: 14, gain: 0.2, a: 0.002, d: 0.3, s: 0.7, r: 0.08,
      filter: 'lowpass', cutoff: 3200, q: 1.5, drive: 0.9, reverb: 0.15 } },
  { cat: 'BATTLE KING', name: 'Power Chord', color: 2, stepPitch: 52, p: {
      wave: 'saw', wave2: 'saw', mix2: 0.5, semi2: 7, gain: 0.2, a: 0.002, d: 0.4, s: 0.75, r: 0.1,
      filter: 'lowpass', cutoff: 3000, q: 1.2, drive: 0.85, reverb: 0.15 } },
  { cat: 'BATTLE KING', name: 'Royal Brass', color: 1, stepPitch: 60, p: {
      wave: 'saw', unison: 2, detune: 8, gain: 0.28, a: 0.03, d: 0.4, s: 0.8, r: 0.22,
      filter: 'lowpass', cutoff: 900, q: 1.2, fenv: 2.4, fdecay: 0.25, vibDepth: 10, vibDelay: 0.3, reverb: 0.3 } },
  { cat: 'BATTLE KING', name: 'Throne Bass', color: 4, stepPitch: 40, p: {
      wave: 'pulse25', wave2: 'tri4', mix2: 0.5, semi2: -12, gain: 0.34, a: 0.002, d: 0.2, s: 0.8, r: 0.06,
      filter: 'lowpass', cutoff: 1800, drive: 0.3 } },
  { cat: 'BATTLE KING', name: 'Timpani', color: 0, stepPitch: 40, p: {
      wave: 'sine', wave2: 'noise', mix2: 0.15, gain: 0.7, oneShot: true, d: 0.9, pitchAmt: 7, pitchTime: 0.08,
      filter: 'lowpass', cutoff: 900, reverb: 0.45 } },
  { cat: 'BATTLE KING', name: 'Orchestra Hit', color: 6, stepPitch: 60, p: {
      wave: 'saw', unison: 3, detune: 20, wave2: 'noise', mix2: 0.2, gain: 0.26, oneShot: true, d: 0.55,
      filter: 'lowpass', cutoff: 2500, fenv: 1.5, fdecay: 0.2, drive: 0.2, reverb: 0.5 } },
  { cat: 'BATTLE KING', name: 'Battle Kick', color: 0, stepPitch: 36, p: {
      wave: 'sine', gain: 0.9, oneShot: true, d: 0.25, pitchAmt: 36, pitchTime: 0.025, drive: 0.4 } },
  { cat: 'BATTLE KING', name: 'Battle Snare', color: 7, stepPitch: 62, p: {
      wave: 'noise', wave2: 'triangle', mix2: 0.4, semi2: -12, gain: 0.5, oneShot: true, d: 0.18, pitchAmt: 12, pitchTime: 0.03,
      drive: 0.3, reverb: 0.22 } },
  { cat: 'BATTLE KING', name: 'Crash Cymbal', color: 7, stepPitch: 80, p: {
      wave: 'noise', gain: 0.22, oneShot: true, d: 1.4, filter: 'highpass', cutoff: 5000, reverb: 0.3 } },
  { cat: 'BATTLE KING', name: 'Soul Slide Lead', color: 5, stepPitch: 72, p: {
      wave: 'pulse25', wave2: 'square', mix2: 0.3, semi2: -12, gain: 0.26, a: 0.01, d: 0.3, s: 0.85, r: 0.2,
      pitchAmt: -1, pitchTime: 0.08, drive: 0.35, vibDepth: 30, vibRate: 6.5, vibDelay: 0.2, echo: 0.3, echoTime: 0.3, reverb: 0.3 } },

  // ---------------- matched to Samples/Audio_Sample.mp3 ----------------
  // Measured: bright sawtooth tones (harmonics fall ~6 dB/octave), instant attack, ~5 dB dip in 0.1 s then flat sustain,
  // near-instant release (hard gated, no reverb), a lead that slides up ~1.5 semitones and settles in ~0.4 s,
  // 60 Hz tracker-style arpeggios, a pure triangle bass, and a harmonic pluck decaying ~25 dB/s with a closing filter.
  // Matched to Instrument_Sample.mp3 (isolated): 12.5% pulse (8th/16th harmonics missing) with a gentle
  // high roll-off, tuned +25 cents, instant attack, ~5 dB settle over 0.25 s, ~35 ms release.
  // Long notes only: linear slide up from about -1.25 st over ~0.29 s, then 5 Hz +-30 cent vibrato.
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Pulse Lead', color: 5, stepPitch: 64, p: {
      wave: 'pulse12', gain: 0.34, a: 0.003, d: 0.3, s: 0.56, r: 0.035, filter: 'lowpass', cutoff: 5500, q: 1,
      tune: 25, pitchAmt: -1.25, pitchTime: 0.29, pitchLin: true, sweepMin: 0.3,
      vibDepth: 30, vibRate: 5, vibDelay: 0.32, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Slide Lead', color: 2, stepPitch: 66, p: {
      wave: 'saw', gain: 0.3, a: 0.003, d: 0.1, s: 0.42, r: 0.01, pitchAmt: -1.5, pitchTime: 0.34, pitchLin: true, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Chord Stab', color: 0, stepPitch: 61, p: {
      wave: 'saw', gain: 0.24, a: 0.002, d: 0.06, s: 0.7, r: 0.01, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Tick Arp', color: 1, stepPitch: 71, p: {
      wave: 'saw', gain: 0.26, a: 0.002, d: 0.1, s: 0.5, r: 0.01, arp: '0 4 7', arpRate: 60, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Saw Lead', color: 3, stepPitch: 73, p: {
      wave: 'saw', gain: 0.28, a: 0.003, d: 0.1, s: 0.42, r: 0.01, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Triangle Bass', color: 4, stepPitch: 45, p: {
      wave: 'triangle', gain: 0.6, a: 0.002, d: 0.1, s: 1, r: 0.01, reverb: 0 } },
  { cat: 'FROM YOUR SAMPLE', name: 'Sample Pluck', color: 6, stepPitch: 50, p: {
      wave: 'saw', gain: 0.4, oneShot: true, a: 0.002, d: 1.4, filter: 'lowpass', cutoff: 650, q: 0.8, fenv: 3, fdecay: 0.3, reverb: 0.1 } },
];

export const PRESET_CATEGORIES = [...new Set(PRESETS.map(p => p.cat))];

export function makeInst(presetName) {
  const pr = PRESETS.find(p => p.name === presetName) || PRESETS[2];
  return { ...structuredClone(DEFAULT_INST), ...structuredClone(pr.p), preset: pr.name };
}

// A clean starting point for an imported audio sample.
export function samplerInst(sample, root = 60, tune = 0) {
  return {
    ...structuredClone(DEFAULT_INST), preset: '', wave: 'sample', wave2: 'none', gain: 0.6,
    a: 0.002, d: 0.2, s: 1, r: 0.12, reverb: 0.05, sample, sRoot: root, tune,
  };
}

// A channel that plays one preset from a SoundFont (.sf2) or DLS file.
export function soundfontInst(file, bank, program) {
  return {
    ...structuredClone(DEFAULT_INST), preset: '', wave: 'soundfont', wave2: 'none', gain: 0.7,
    a: 0.002, d: 0.3, s: 1, r: 0.2, reverb: 0.12, sfFile: file, sfBank: bank, sfProgram: program, sfEnv: true,
  };
}

export function presetInfo(name) {
  return PRESETS.find(p => p.name === name);
}

// Channel colour palette
export const COLORS = ['#ff2a2a', '#ffde00', '#ff8a1f', '#42e0ff', '#3c7dff', '#d64cff', '#4cff6a', '#e8e8e8'];
