// ChipTune - main application wiring.
import { Engine, Transport, renderOffline, encodeWav } from './engine.js';
import { PRESETS, PRESET_CATEGORIES, WAVES, COLORS, makeInst, presetInfo, DEFAULT_INST, samplerInst, soundfontInst } from './presets.js';
import { isModuleFile, readModule, moduleToProject, moduleSongs } from './modules.js';
import { isSoundfontFile, addFontBytes, getFont, loadFont, findPreset, presetLabel } from './soundfont.js';
import { setDecodeContext, loadSample, sampleInfo, addSampleBytes, detectPitch, isAudioFile, ensureProjectSamples } from './samples.js';
import { newProject, normalizeProject, addChannel, addPattern, TEMPLATES, noteName, uid, SCALES, KEY_NAMES, nearestInScale } from './project.js';
import { PianoRoll, Playlist, T, setCanvasSkin } from './views.js';
import { api } from './api.js';

const $ = s => document.querySelector(s);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cleanName = s => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80);

// ===================== app state =====================
const app = {
  project: newProject(),
  fileName: null, dirty: false,
  sel: null, patId: null,
  mode: 'pattern', tab: 'piano',
  barPage: 0, songStart: 0, showGhosts: true,
  heldKeys: new Set(), kbBase: 60,
  undoStack: [], redoStack: [],
  ctx: null, engine: null, transport: null,
  curPattern() { return this.project.patterns.find(p => p.id === this.patId) || this.project.patterns[0]; },
  selChannel() { return this.project.channels.find(c => c.id === this.sel) || null; },
  snapshot,
  changed,
  preview,
  liveStart, liveStop,
  status,
  setPattern,
  showTab,
  setSongStart,
};
window.mmApp = app; // handy for debugging

// ===================== status line (typewriter) =====================
let stTimer = null;
function status(msg) {
  const e = $('#status');
  clearInterval(stTimer);
  let i = 0; e.textContent = '';
  stTimer = setInterval(() => { i += 2; e.textContent = msg.slice(0, i); if (i >= msg.length) clearInterval(stTimer); }, 18);
}

// ===================== undo / change tracking =====================
// Undo states also remember the selected channel and pattern, so undoing a removal re-selects it.
const undoState = () => ({ p: JSON.stringify(app.project), sel: app.sel, patId: app.patId });
function restoreState(st) {
  app.project = JSON.parse(st.p); app.sel = st.sel; app.patId = st.patId;
  afterReplace();
}
function snapshot() {
  app.undoStack.push(undoState());
  if (app.undoStack.length > 150) app.undoStack.shift();
  app.redoStack.length = 0;
}
function undo() {
  if (!app.undoStack.length) return status('Nothing to undo.');
  app.redoStack.push(undoState());
  restoreState(app.undoStack.pop()); status('Undone.');
}
function redo() {
  if (!app.redoStack.length) return status('Nothing to redo.');
  app.undoStack.push(undoState());
  restoreState(app.redoStack.pop()); status('Redone.');
}
function afterReplace(fresh) {
  const pr = app.project;
  if (!pr.channels.find(c => c.id === app.sel)) app.sel = pr.channels[0]?.id || null;
  if (!pr.patterns.find(p => p.id === app.patId)) app.patId = pr.patterns[0]?.id || null;
  if (fresh) { app.undoStack = []; app.redoStack = []; app.songStart = 0; app.barPage = 0; }
  pianoRoll.resetSelection();
  if (app.engine) app.engine.syncChannels(pr);
  if (app.transport) { app.transport.setTempo(pr.bpm, pr.swing); app.transport.invalidate(); }
  if (!fresh) app.dirty = true;
  renderAll();
  ensureProjectSamples(pr).then(missing => {
    if (missing.length) status('Missing from the Samples folder: ' + missing.join(', '));
    renderInst();
  });
}
function changed(kind, light) {
  app.dirty = true;
  app.transport && app.transport.invalidate();
  if (app.engine && (kind === 'inst' || kind === 'channels' || kind === 'mix' || kind === 'master')) app.engine.syncChannels(app.project);
  if (!light) {
    if (kind === 'notes') updateRackSteps();
    else if (kind === 'pattern') { renderPatbar(); renderRack(); }
    else if (kind === 'channels') { renderRack(); renderInst(); }
    else if (kind === 'all') renderAll();
  } else if (kind === 'notes') updateRackSteps();
  pianoRoll.redraw(); playlist.redraw();
  updateTitle();
}
function updateTitle() {
  const n = app.fileName || app.project.name || 'Untitled';
  document.title = (app.dirty ? '* ' : '') + n + ' - ChipTune';
  $('#projname').textContent = n + (app.dirty ? ' *' : '') + (app.fileName ? '' : ' (unsaved)');
}

// ===================== audio =====================
async function initAudio() {
  app.ctx = new AudioContext({ latencyHint: 'interactive' });
  setDecodeContext(app.ctx);
  const eng = new Engine(app.ctx);
  await eng.init();
  app.engine = eng;
  app.transport = new Transport(eng, () => app.project);
  app.transport.onStop = () => { $('#playBtn').classList.remove('on'); };
  eng.syncChannels(app.project);
}
function resumeAudio() { if (app.ctx && app.ctx.state !== 'running') app.ctx.resume(); }

function preview(p, v = 0.8, dur = 0.25) {
  const ch = app.selChannel(); if (!app.engine || !ch) return;
  resumeAudio();
  app.engine.scheduleNote(ch, p, app.ctx.currentTime, dur, v);
}
function liveStart(p, ch = app.selChannel()) {
  if (!app.engine || !ch) return null;
  resumeAudio();
  app.heldKeys.add(p); pianoRoll.redraw();
  return { p, ch, voice: app.engine.scheduleNote(ch, p, app.ctx.currentTime, null, 0.85) };
}
function liveStop(h) {
  if (!h) return;
  app.heldKeys.delete(h.p); pianoRoll.redraw();
  if (h.voice && !h.ch.inst.oneShot) h.voice.release();
}
function previewInst(inst, p) {
  const eng = app.engine; if (!eng) return;
  resumeAudio();
  const ch = { id: '__preview', inst, vol: 0.8, pan: 0 };
  let s = eng.strips.get(ch.id);
  if (!s) { s = eng.makeStrip(); eng.strips.set(ch.id, s); }
  eng.updateStrip(s, ch, true);
  eng.scheduleNote(ch, p, app.ctx.currentTime, 0.45, 0.85);
}

// ===================== transport =====================
function play() {
  if (!app.transport) return;
  resumeAudio();
  if (app.transport.playing) { stop(); return; }
  let mode = app.mode;
  if (mode === 'song' && !app.project.playlist.clips.length) { status('The playlist is empty. Playing the pattern instead.'); mode = 'pattern'; }
  app.transport.loop = mode === 'pattern' ? true : $('#loopBtn').classList.contains('on');
  app.transport.setTempo(app.project.bpm, app.project.swing);
  app.transport.play(mode, app.patId, mode === 'song' ? app.songStart * 16 : 0);
  $('#playBtn').classList.add('on');
}
function stop() { app.transport && app.transport.stop(); $('#playBtn').classList.remove('on'); }
function restartIfPlaying() { if (app.transport && app.transport.playing) { app.transport.stop(); play(); } }
function setMode(m) {
  app.mode = m;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  showTab(m === 'song' ? 'playlist' : 'piano');
  restartIfPlaying();
}
function setSongStart(bar) { app.songStart = bar; playlist.redraw(); if (app.transport?.playing && app.mode === 'song') restartIfPlaying(); }
function setPattern(id, keepTab) {
  app.patId = id;
  app.barPage = 0;
  pianoRoll.resetSelection();
  renderPatbar(); renderRack();
  pianoRoll.redraw(); playlist.redraw();
  if (app.transport?.playing && app.mode === 'pattern') restartIfPlaying();
  if (!keepTab) pianoRoll.scrollToNotes();
}
function showTab(t) {
  app.tab = t;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('#pianoView').classList.toggle('hidden', t !== 'piano');
  $('#playlistView').classList.toggle('hidden', t !== 'playlist');
  $('#pianoTools').classList.toggle('hidden', t !== 'piano');
  $('#playlistTools').classList.toggle('hidden', t !== 'playlist');
  (t === 'piano' ? pianoRoll : playlist).resize();
}

// ===================== rendering: top bars =====================
function renderTransport() {
  const pr = app.project;
  $('#bpm').value = pr.bpm;
  $('#gTrans').value = pr.transpose || 0;
  $('#gTune').value = pr.tune || 0;
  $('#keySel').value = pr.scaleKey || 0;
  $('#scaleSel').value = pr.scale || 'none';
  $('#swing').value = pr.swing || 0;
  $('#room').value = pr.reverbDecay ?? 3.2;
  $('#master').value = pr.masterVol ?? 0.8;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === app.mode));
}
function renderPatbar() {
  const sel = $('#patSel'); sel.innerHTML = '';
  app.project.patterns.forEach((p, i) => sel.append(el('option', { value: p.id }, (i + 1) + '. ' + p.name)));
  const cur = app.curPattern();
  if (cur) { sel.value = cur.id; app.patId = cur.id; }
  const bars = $('#patBars'); bars.innerHTML = '';
  for (const b of [1, 2, 3, 4, 6, 8, 12, 16]) bars.append(el('option', { value: b }, b));
  if (cur && ![1, 2, 3, 4, 6, 8, 12, 16].includes(cur.bars)) bars.append(el('option', { value: cur.bars }, cur.bars));
  if (cur) bars.value = cur.bars;
  updateRemoveButtons();
}

// ===================== channel rack =====================
let rackSteps = new Map();
let paint = null;
window.addEventListener('pointerup', () => { if (paint) { paint = null; changed('notes'); } });

function stepState(pat, ch, s) {
  const notes = pat.notes[ch.id] || [];
  let on = false, other = false;
  for (const n of notes) {
    if (Math.abs(n.s - s) < 1e-6 && n.p === ch.stepPitch) on = true;
    else if (n.s >= s && n.s < s + 1) other = true;
  }
  return { on, other };
}
function toggleStep(ch, s, forceOn) {
  const pat = app.curPattern();
  const notes = pat.notes[ch.id] || (pat.notes[ch.id] = []);
  const i = notes.findIndex(n => Math.abs(n.s - s) < 1e-6 && n.p === ch.stepPitch);
  if (i >= 0 && forceOn !== true) { notes.splice(i, 1); return false; }
  if (i < 0 && forceOn !== false) {
    notes.push({ s, l: 1, p: ch.stepPitch, v: 0.8 });
    if (app.engine) { resumeAudio(); app.engine.scheduleNote(ch, ch.stepPitch, app.ctx.currentTime, 0.12, 0.8); }
    return true;
  }
  return i >= 0;
}
function renderRack() {
  const rack = $('#rack'); rack.innerHTML = '';
  rackSteps = new Map();
  const pat = app.curPattern();
  // bar pager
  const pager = $('#barPager'); pager.innerHTML = '';
  if (pat && pat.bars > 1) {
    app.barPage = clamp(app.barPage, 0, pat.bars - 1);
    pager.append(el('span', { class: 'lbl' }, 'BAR'));
    for (let b = 0; b < pat.bars; b++) {
      pager.append(el('button', { class: app.barPage === b ? 'on' : '', onclick: () => { app.barPage = b; renderRack(); } }, b + 1));
    }
    requestAnimationFrame(() => pager.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  } else app.barPage = 0;
  const anySolo = app.project.channels.some(c => c.solo);
  for (const ch of app.project.channels) {
    const audible = !ch.mute && (!anySolo || ch.solo);
    const row = el('div', { class: 'row' + (ch.id === app.sel ? ' sel' : '') });
    row.append(
      el('button', { class: 'led' + (audible ? '' : ' off'), title: 'Mute (right-click: solo)',
        onclick: () => { ch.mute = !ch.mute; changed('mix'); renderRack(); },
        oncontextmenu: e => { e.preventDefault(); ch.solo = !ch.solo; changed('mix'); renderRack(); } }),
      el('button', { class: 'solo' + (ch.solo ? ' on' : ''), title: 'Solo', onclick: () => { ch.solo = !ch.solo; changed('mix'); renderRack(); } }, 'S'),
      el('button', { class: 'chname', style: `border-left-color:${T.colors[ch.color % 8]}`, title: 'Click: select. Double-click: rename',
        onclick: () => selectChannel(ch.id), ondblclick: () => renameChannel(ch) }, ch.name.toUpperCase()),
    );
    const vol = el('input', { type: 'range', class: 'mini', min: 0, max: 1.2, step: 0.01, title: 'Volume' });
    vol.value = ch.vol;
    bindLive(vol, v => { ch.vol = v; changed('mix', true); });
    const pan = el('input', { type: 'range', class: 'mini', min: -1, max: 1, step: 0.01, title: 'Pan (double-click: center)' });
    pan.value = ch.pan;
    bindLive(pan, v => { ch.pan = v; changed('mix', true); });
    pan.addEventListener('dblclick', () => { ch.pan = 0; pan.value = 0; changed('mix', true); });
    row.append(vol, pan);
    const steps = el('div', { class: 'steps' });
    const els = [];
    for (let i = 0; i < 16; i++) {
      const s = app.barPage * 16 + i;
      const b = el('button', { class: 'step' + (Math.floor(i / 4) % 2 ? ' alt' : '') });
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (e.button === 2) return;
        snapshot();
        const nowOn = toggleStep(ch, s);
        paint = { ch, on: nowOn };
        updateRackSteps(); pianoRoll.redraw(); playlist.redraw();
        app.transport?.invalidate();
      });
      b.addEventListener('pointerenter', () => {
        if (!paint || paint.ch !== ch) return;
        toggleStep(ch, s, paint.on);
        updateRackSteps(); pianoRoll.redraw();
        app.transport?.invalidate();
      });
      b.addEventListener('contextmenu', e => e.preventDefault());
      els.push(b); steps.append(b);
    }
    rackSteps.set(ch.id, els);
    row.append(steps);
    rack.append(row);
  }
  if (!app.project.channels.length) rack.append(el('div', { class: 'row lbl' }, 'No channels. Press + ADD.'));
  updateRackSteps();
  updateRemoveButtons();
}
function updateRackSteps() {
  const pat = app.curPattern(); if (!pat) return;
  for (const ch of app.project.channels) {
    const els = rackSteps.get(ch.id); if (!els) continue;
    els.forEach((b, i) => {
      const st = stepState(pat, ch, app.barPage * 16 + i);
      b.classList.toggle('on', st.on);
      b.classList.toggle('other', st.other);
    });
  }
}
let lastPlayStep = -1;
function updateRackPlayhead() {
  const pos = app.transport?.playing && app.mode === 'pattern' ? Math.floor(app.transport.position()) : -1;
  const col = pos >= 0 && Math.floor(pos / 16) === app.barPage ? pos % 16 : -1;
  if (col === lastPlayStep) return;
  lastPlayStep = col;
  for (const els of rackSteps.values()) els.forEach((b, i) => b.classList.toggle('play', i === col));
}
function updateRemoveButtons() {
  const ch = app.selChannel(), pat = app.curPattern();
  const rc = $('#remCh'), rp = $('#patDel');
  rc.disabled = !ch; rc.title = ch ? `Remove the selected channel ("${ch.name}"). Ctrl+Z brings it back.` : 'Select a channel to remove';
  rp.disabled = app.project.patterns.length <= 1;
  rp.title = app.project.patterns.length <= 1 ? 'A song needs at least one pattern' : `Remove pattern "${pat?.name}" and its playlist clips. Ctrl+Z brings it back.`;
}
function selectChannel(id) {
  app.sel = id;
  pianoRoll.resetSelection();
  document.querySelectorAll('#rack .row').forEach((r, i) => r.classList.toggle('sel', app.project.channels[i]?.id === id));
  renderInst(); updateRemoveButtons();
  pianoRoll.scrollToNotes();
}

// ===================== instrument panel =====================
const fmt = {
  sec: v => v < 1 ? Math.round(v * 1000) + 'MS' : v.toFixed(2) + 'S',
  pct: v => Math.round(v * 100) + '%',
  hz: v => v >= 1000 ? (v / 1000).toFixed(1) + 'K' : Math.round(v) + 'HZ',
  rate: v => v.toFixed(1) + 'HZ',
  int: v => String(Math.round(v)),
  semi: v => (v > 0 ? '+' : '') + Math.round(v) + ' ST',
  cents: v => Math.round(v) + ' CT',
  oct: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' OCT',
  num: v => v.toFixed(2),
};
const CTRL = {
  mix2: { l: 'MIX', min: 0, max: 1, step: 0.01, f: fmt.pct },
  semi2: { l: 'SEMI', min: -24, max: 24, step: 1, f: fmt.semi },
  det2: { l: 'FINE', min: -100, max: 100, step: 1, f: fmt.cents },
  unison: { l: 'VOICES', min: 1, max: 5, step: 1, f: fmt.int },
  detune: { l: 'SPREAD', min: 0, max: 50, step: 1, f: fmt.cents },
  a: { l: 'ATTACK', min: 0.002, max: 3, log: true, f: fmt.sec },
  d: { l: 'DECAY', min: 0.005, max: 4, log: true, f: fmt.sec },
  s: { l: 'SUSTAIN', min: 0, max: 1, step: 0.01, f: fmt.pct },
  r: { l: 'RELEASE', min: 0.005, max: 4, log: true, f: fmt.sec },
  gain: { l: 'LEVEL', min: 0, max: 1, step: 0.01, f: fmt.pct },
  cutoff: { l: 'CUTOFF', min: 30, max: 18000, log: true, f: fmt.hz },
  q: { l: 'RESONANCE', min: 0.1, max: 20, log: true, f: fmt.num },
  fenv: { l: 'ENV AMT', min: -4, max: 6, step: 0.1, f: fmt.oct },
  fdecay: { l: 'ENV DECAY', min: 0.01, max: 3, log: true, f: fmt.sec },
  vibDepth: { l: 'VIB DEPTH', min: 0, max: 100, step: 1, f: fmt.cents },
  vibRate: { l: 'VIB RATE', min: 0.5, max: 15, step: 0.1, f: fmt.rate },
  vibDelay: { l: 'VIB DELAY', min: 0, max: 2, step: 0.01, f: fmt.sec },
  pitchAmt: { l: 'SWEEP', min: -36, max: 36, step: 0.25, f: v => (v > 0 ? '+' : '') + (Math.round(v * 4) / 4) + ' ST' },
  tune: { l: 'TUNE', min: -100, max: 100, step: 1, f: v => (v > 0 ? '+' : '') + Math.round(v) + ' CT' },
  transpose: { l: 'TRANSPOSE', min: -24, max: 24, step: 1, f: fmt.semi },
  sStart: { l: 'START', min: 0, max: 0.99, step: 0.001, f: fmt.pct },
  sEnd: { l: 'END', min: 0.01, max: 1, step: 0.001, f: fmt.pct },
  sLoopStart: { l: 'LOOP FROM', min: 0, max: 0.99, step: 0.001, f: fmt.pct },
  sweepMin: { l: 'SWEEP IF >', min: 0, max: 2, step: 0.05, f: v => v > 0 ? fmt.sec(v) : 'ALWAYS' },
  pitchTime: { l: 'SWEEP TIME', min: 0.005, max: 1, log: true, f: fmt.sec },
  arpRate: { l: 'ARP SPEED', min: 2, max: 60, step: 1, f: fmt.rate },
  drive: { l: 'DRIVE', min: 0, max: 1, step: 0.01, f: fmt.pct },
  bits: { l: 'BITS', min: 1, max: 16, step: 1, f: fmt.int },
  crush: { l: 'CRUSH', min: 1, max: 32, step: 1, f: v => '/' + Math.round(v) },
  trem: { l: 'TREMOLO', min: 0, max: 1, step: 0.01, f: fmt.pct },
  tremRate: { l: 'TREM RATE', min: 0.5, max: 20, step: 0.1, f: fmt.rate },
  echo: { l: 'ECHO', min: 0, max: 1, step: 0.01, f: fmt.pct },
  echoTime: { l: 'ECHO TIME', min: 0.02, max: 1.5, step: 0.005, f: fmt.sec },
  echoFb: { l: 'FEEDBACK', min: 0, max: 0.9, step: 0.01, f: fmt.pct },
  reverb: { l: 'REVERB', min: 0, max: 1, step: 0.01, f: fmt.pct },
};
const STRIP_KEYS = new Set(['drive', 'bits', 'crush', 'trem', 'tremRate', 'echo', 'echoTime', 'echoFb', 'reverb']);

// range input with one undo snapshot per drag
function bindLive(inp, set, conv = v => v) {
  inp.addEventListener('input', () => { if (!inp._s) { snapshot(); inp._s = true; } set(conv(+inp.value)); });
  inp.addEventListener('change', () => { inp._s = false; inp.blur(); });
}
function control(ch, key) {
  const d = CTRL[key];
  const toS = v => d.log ? Math.round(1000 * Math.log(v / d.min) / Math.log(d.max / d.min)) : v;
  const fromS = x => d.log ? d.min * Math.pow(d.max / d.min, x / 1000) : x;
  const inp = el('input', { type: 'range', min: d.log ? 0 : d.min, max: d.log ? 1000 : d.max, step: d.log ? 1 : d.step });
  inp.value = toS(ch.inst[key] ?? DEFAULT_INST[key]);
  const val = el('span', { class: 'v' }, d.f(ch.inst[key] ?? DEFAULT_INST[key]));
  bindLive(inp, v => { ch.inst[key] = v; val.textContent = d.f(v); if (STRIP_KEYS.has(key)) changed('inst', true); else { app.dirty = true; updateTitle(); } }, fromS);
  inp.addEventListener('dblclick', () => { snapshot(); ch.inst[key] = DEFAULT_INST[key]; inp.value = toS(DEFAULT_INST[key]); val.textContent = d.f(DEFAULT_INST[key]); changed('inst', true); });
  return el('div', { class: 'ctl', title: 'Double-click to reset' }, el('span', { class: 'k' }, d.l), inp, val);
}
function section(title, ...kids) { return el('div', { class: 'isec' }, el('div', { class: 't' }, title), ...kids); }

function renderInst() {
  const box = $('#inst'); box.innerHTML = '';
  const ch = app.selChannel();
  $('#instTitle').textContent = ch ? ch.name.toUpperCase() : '';
  if (!ch) { box.append(el('div', { class: 'lbl' }, 'Select or add a channel.')); return; }
  const inst = ch.inst;

  // preset + channel actions
  const presetSel = el('select', { title: 'Load a preset (replaces this sound)' });
  for (const [folder, presets] of presetGroups()) {
    const og = el('optgroup', { label: folder });
    for (const p of presets) og.append(el('option', { value: p.name }, p.name));
    presetSel.append(og);
  }
  if (!PRESETS.find(p => p.name === inst.preset)) presetSel.prepend(el('option', { value: '' }, '(custom)'));
  presetSel.value = PRESETS.find(p => p.name === inst.preset) ? inst.preset : '';
  presetSel.addEventListener('change', () => {
    snapshot();
    const info = presetInfo(presetSel.value);
    const wasPresetName = PRESETS.some(p => p.name === ch.name);
    ch.inst = makeInst(presetSel.value);
    if (wasPresetName) ch.name = presetSel.value;
    ch.stepPitch = info?.stepPitch ?? ch.stepPitch;
    changed('channels');
    preview(ch.stepPitch);
  });
  const stepSel = el('select', { title: 'Note the step sequencer writes' });
  for (let p = 24; p <= 108; p++) stepSel.append(el('option', { value: p }, noteName(p)));
  stepSel.value = ch.stepPitch;
  stepSel.addEventListener('change', () => { snapshot(); ch.stepPitch = +stepSel.value; changed('notes'); pianoRoll.redraw(); preview(ch.stepPitch); });
  const idx = app.project.channels.indexOf(ch);
  box.append(el('div', { class: 'irow' },
    el('span', { class: 'lbl' }, 'PRESET'), presetSel,
    el('button', { onclick: () => preview(ch.stepPitch), title: 'Hear it' }, '♪ TEST'),
  ));
  box.append(el('div', { class: 'irow' },
    el('button', { class: 'colorbtn', style: `background:${T.colors[ch.color % 8]};border-color:${T.colors[ch.color % 8]}`, title: 'Change color',
      onclick: () => { ch.color = (ch.color + 1) % 8; changed('channels'); } }),
    el('button', { onclick: () => renameChannel(ch) }, 'RENAME'),
    el('button', { onclick: () => cloneChannel(ch) }, 'CLONE'),
    el('button', { disabled: idx <= 0, onclick: () => moveChannel(ch, -1) }, '▲'),
    el('button', { disabled: idx >= app.project.channels.length - 1, onclick: () => moveChannel(ch, 1) }, '▼'),
    el('button', { onclick: () => deleteChannel(ch), title: 'Remove this channel (Ctrl+Z brings it back)' }, '- REMOVE'),
    el('span', { class: 'lbl', style: 'margin-left:auto' }, 'STEP NOTE'), stepSel,
  ));

  // oscillators
  const waveBtns = (key, allowNone) => {
    const wrap = el('div', { class: 'waves' });
    const list = allowNone ? [{ id: 'none', label: 'OFF' }, ...WAVES] : WAVES;
    for (const w of list) {
      wrap.append(el('button', { class: inst[key] === w.id ? 'on' : '', onclick: () => {
        snapshot(); inst[key] = w.id; inst.preset = ''; renderInst(); changed('inst');
        preview(ch.stepPitch);
      } }, w.label));
    }
    return wrap;
  };
  box.append(section('OSC 1  (MAIN WAVE)', waveBtns('wave')));
  const osc2 = section('OSC 2  (LAYER)', waveBtns('wave2', true));
  if (inst.wave2 && inst.wave2 !== 'none') osc2.append(el('div', { class: 'igrid', style: 'margin-top:6px' }, control(ch, 'mix2'), control(ch, 'semi2'), control(ch, 'det2')));
  box.append(osc2);
  if (inst.wave === 'soundfont' || inst.wave2 === 'soundfont') box.append(soundfontSection(ch));
  if (inst.wave === 'sample' || inst.wave2 === 'sample') box.append(samplerSection(ch));
  if (inst.wave === 'custom' || inst.wave2 === 'custom') box.append(section('WAVE DRAW  (CLICK + DRAG)', waveDraw(ch)));
  box.append(section('VOICE', el('div', { class: 'igrid' }, control(ch, 'gain'), control(ch, 'unison'), control(ch, 'transpose'), control(ch, 'detune'), control(ch, 'tune'))));

  const oneShot = el('button', { class: 'toggle' + (inst.oneShot ? ' on' : ''), title: 'Drum mode: ignore note length, just decay',
    onclick: () => { snapshot(); inst.oneShot = !inst.oneShot; renderInst(); changed('inst'); } }, 'ONE-SHOT');
  box.append(section('ENVELOPE', el('div', { class: 'igrid' }, control(ch, 'a'), control(ch, 'd'), control(ch, 's'), control(ch, 'r')), el('div', { style: 'margin-top:6px' }, oneShot)));

  const ftype = el('select');
  for (const t of ['none', 'lowpass', 'highpass', 'bandpass']) ftype.append(el('option', { value: t }, t.toUpperCase()));
  ftype.value = inst.filter || 'none';
  ftype.addEventListener('change', () => { snapshot(); inst.filter = ftype.value; renderInst(); changed('inst'); });
  const fsec = section('FILTER', el('div', { class: 'irow' }, el('span', { class: 'lbl' }, 'TYPE'), ftype));
  if (inst.filter && inst.filter !== 'none') fsec.append(el('div', { class: 'igrid' }, control(ch, 'cutoff'), control(ch, 'q'), control(ch, 'fenv'), control(ch, 'fdecay')));
  box.append(fsec);

  const arpIn = el('input', { type: 'text', value: inst.arp || '', placeholder: 'e.g. 0 4 7', style: 'width:130px', title: 'Semitone offsets, cycled fast (chiptune chords)' });
  arpIn.addEventListener('change', () => { snapshot(); inst.arp = arpIn.value.trim(); changed('inst'); preview(ch.stepPitch, 0.8, 0.6); });
  const linBtn = el('button', { class: 'toggle' + (inst.pitchLin ? ' on' : ''), title: 'Sweep at a steady rate instead of fast-then-slow',
    onclick: () => { snapshot(); inst.pitchLin = !inst.pitchLin; renderInst(); changed('inst'); preview(ch.stepPitch, 0.8, 0.6); } }, 'LINEAR SWEEP');
  box.append(section('PITCH  (VIBRATO / SWEEP / ARPEGGIO)',
    el('div', { class: 'igrid' }, control(ch, 'vibDepth'), control(ch, 'vibRate'), control(ch, 'vibDelay'), control(ch, 'pitchAmt'), control(ch, 'pitchTime'), control(ch, 'sweepMin'), control(ch, 'arpRate')),
    el('div', { class: 'irow', style: 'margin-top:6px' }, el('span', { class: 'lbl' }, 'ARP NOTES'), arpIn,
      ...['0 4 7', '0 3 7', '0 7 12', '0 12'].map(a => el('button', { onclick: () => { snapshot(); inst.arp = a; arpIn.value = a; changed('inst'); preview(ch.stepPitch, 0.8, 0.6); } }, a)),
      el('button', { onclick: () => { snapshot(); inst.arp = ''; arpIn.value = ''; changed('inst'); } }, 'OFF')),
    el('div', { class: 'irow' }, linBtn)));

  box.append(section('EFFECTS', el('div', { class: 'igrid' },
    control(ch, 'drive'), control(ch, 'bits'), control(ch, 'crush'), control(ch, 'reverb'),
    control(ch, 'trem'), control(ch, 'tremRate'), control(ch, 'echo'), control(ch, 'echoTime'), control(ch, 'echoFb')),
    el('div', { class: 'irow', style: 'margin-top:6px' }, el('span', { class: 'lbl' }, 'ECHO SYNC'),
      ...[['1/16', 1], ['1/8', 2], ['1/8.', 3], ['1/4', 4]].map(([l, st]) => el('button', { onclick: () => {
        snapshot(); inst.echoTime = Math.min(1.5, st * 60 / app.project.bpm / 4); renderInst(); changed('inst');
      } }, l)))));
}

function waveDraw(ch) {
  const inst = ch.inst;
  if (!inst.table || inst.table.length !== 32) inst.table = [...DEFAULT_INST.table];
  const cw = 12, rh = 6;
  const cv = el('canvas', { id: 'waveDraw', width: 32 * cw, height: 16 * rh });
  const g = cv.getContext('2d');
  const draw = () => {
    g.fillStyle = T.waveBg; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = T.waveMid; g.fillRect(0, 8 * rh - 1, cv.width, 1);
    for (let i = 0; i < 32; i++) {
      const v = inst.table[i];
      g.fillStyle = T.colors[ch.color % 8];
      const y = (15 - v) * rh;
      g.fillRect(i * cw + 1, y, cw - 2, rh);
      g.globalAlpha = 0.25; g.fillRect(i * cw + 1, Math.min(y, 8 * rh), cw - 2, Math.abs(8 * rh - y)); g.globalAlpha = 1;
    }
  };
  let drawing = false;
  const setAt = e => {
    const r = cv.getBoundingClientRect();
    const i = clamp(Math.floor((e.clientX - r.left) / cw), 0, 31);
    const v = clamp(15 - Math.floor((e.clientY - r.top) / rh), 0, 15);
    inst.table[i] = v; draw();
  };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); snapshot(); drawing = true; setAt(e); });
  cv.addEventListener('pointermove', e => { if (drawing) setAt(e); });
  cv.addEventListener('pointerup', () => { drawing = false; inst.preset = ''; changed('inst'); preview(ch.stepPitch, 0.8, 0.4); });
  draw();
  const shape = (name, fn) => el('button', { onclick: () => { snapshot(); inst.table = Array.from({ length: 32 }, (_, i) => clamp(Math.round(fn(i)), 0, 15)); draw(); changed('inst'); preview(ch.stepPitch, 0.8, 0.4); } }, name);
  return el('div', {}, cv, el('div', { class: 'irow', style: 'margin-top:6px' },
    shape('SINE', i => 7.5 + 7.5 * Math.sin(i / 32 * Math.PI * 2)),
    shape('SAW', i => i / 31 * 15),
    shape('HALF-SINE', i => i < 16 ? 15 * Math.sin(i / 16 * Math.PI) : 0),
    shape('ORGAN', i => 7.5 + 4 * Math.sin(i / 32 * Math.PI * 2) + 2.5 * Math.sin(i / 16 * Math.PI * 2) + 1.5 * Math.sin(i / 8 * Math.PI * 2)),
    shape('RANDOM', () => Math.random() * 15)));
}

// ===================== sampler =====================
function pickAudio(cb) {
  const inp = $('#audioFile');
  inp.onchange = () => { const f = [...inp.files]; inp.value = ''; if (f.length) cb(f); };
  inp.click();
}
// Copies audio files into the Samples folder and turns them into instruments.
async function importAudio(fileList, targetCh) {
  const all = [...fileList];
  const fontFiles = all.filter(f => isSoundfontFile(f.name));
  for (const f of fontFiles) await importSoundfont(f, fontFiles.length === 1 && !all.some(x => isAudioFile(x.name)) ? targetCh : null);
  const files = all.filter(f => isAudioFile(f.name));
  if (!files.length) { if (!fontFiles.length) status('ChipTune can import audio (WAV, MP3, OGG, FLAC, M4A) and SoundFonts (SF2, DLS).'); return; }
  resumeAudio();
  let first = true, last = null, made = 0;
  for (const f of files) {
    status('Importing ' + f.name + '...');
    try {
      const bytes = await f.arrayBuffer();
      const saved = await api.uploadSample(f.name, new Blob([bytes]));
      const info = await addSampleBytes(saved.name, bytes);
      const det = detectPitch(info.buf);
      const root = det && det.confidence > 0.5 ? det.root : 60, cents = det && det.confidence > 0.5 ? det.cents : 0;
      if (first) snapshot();
      first = false;
      let ch;
      if (targetCh && files.length === 1) {
        ch = targetCh;
        Object.assign(ch.inst, { wave: 'sample', sample: saved.name, sRoot: root, tune: -cents, sStart: 0, sEnd: 1, sLoopStart: 0, preset: '' });
      } else {
        ch = addChannel(app.project, 'Square 50%', saved.name.replace(/\.[^.]+$/, '').slice(0, 40));
        ch.inst = samplerInst(saved.name, root, -cents);
        ch.color = app.project.channels.length % 8;
      }
      ch.stepPitch = root;
      last = ch; made++;
      const off = det && det.confidence > 0.5 && det.cents ? ` ${det.cents > 0 ? '+' : ''}${det.cents} cents` : '';
      const pitchMsg = det && det.confidence > 0.5 ? (det.notes > 1 ? `several notes, tuned${off || ' 0 cents'}, root ${noteName(det.root)}` : `pitch ${noteName(det.root)}${off}, auto-tuned`) : 'no clear pitch, root set to C4';
      status(`Imported ${saved.name} (${info.duration.toFixed(1)} s, ${pitchMsg}).`);
    } catch (e) { status('Could not import ' + f.name + ': ' + e.message); }
  }
  if (!last) return;
  app.sel = last.id;
  changed('channels');
  showTab('piano');
  if (made > 1) status(`Imported ${made} samples as new channels.`);
  preview(last.stepPitch, 0.8, 0.6);
}

function drawSampleWave(cv, info, inst) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, n = info.peaks.length / 2;
  g.fillStyle = T.waveBg; g.fillRect(0, 0, W, H);
  g.fillStyle = T.waveMid; g.fillRect(0, H / 2, W, 1);
  const st = inst.sStart || 0, en = inst.sEnd ?? 1, lp = Math.max(inst.sLoopStart || 0, st);
  if (inst.sLoop) { g.fillStyle = 'rgba(255,222,0,0.12)'; g.fillRect(lp * W, 0, (en - lp) * W, H); }
  g.fillStyle = T.colors[0] ? T.scopeFg : '#ffde00';
  for (let x = 0; x < W; x++) {
    let i = Math.floor((inst.sRev ? (W - 1 - x) : x) / W * n);
    const mn = info.peaks[i * 2], mx = info.peaks[i * 2 + 1];
    g.fillRect(x, H / 2 - mx * H / 2, 1, Math.max(1, (mx - mn) * H / 2));
  }
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, st * W, H); g.fillRect(en * W, 0, W - en * W, H);
  const mark = (f, col, label) => { g.fillStyle = col; g.fillRect(Math.round(f * W) - 1, 0, 2, H); g.font = '600 10px "Segoe UI", sans-serif'; g.fillText(label, Math.min(W - 10, Math.round(f * W) + 3), 11); };
  mark(st, '#4cff6a', 'S'); mark(en, '#ff4a3a', 'E');
  if (inst.sLoop) mark(lp, '#ffde00', 'L');
}

function samplerSection(ch) {
  const inst = ch.inst;
  const sec = section('SAMPLER  (AUDIO FILE)');
  const sel = el('select', { style: 'min-width:240px;max-width:320px' });
  sel.append(el('option', { value: '' }, '(choose a sample)'));
  if (inst.sample) sel.append(el('option', { value: inst.sample }, inst.sample));
  sel.value = inst.sample || '';
  api.samples().then(list => {
    sel.innerHTML = ''; sel.append(el('option', { value: '' }, '(choose a sample)'));
    for (const it of list) sel.append(el('option', { value: it.name }, it.name));
    if (inst.sample && !list.some(i => i.name === inst.sample)) sel.append(el('option', { value: inst.sample }, inst.sample + ' (missing)'));
    sel.value = inst.sample || '';
  }).catch(() => {});
  sel.addEventListener('change', async () => {
    snapshot();
    inst.sample = sel.value; inst.sStart = 0; inst.sEnd = 1; inst.sLoopStart = 0; inst.preset = '';
    if (!inst.sample) { renderInst(); return; }
    try {
      const info = await loadSample(inst.sample);
      const det = detectPitch(info.buf);
      if (det && det.confidence > 0.5) { inst.sRoot = det.root; inst.tune = -det.cents; ch.stepPitch = det.root; }
      changed('channels'); preview(ch.stepPitch, 0.8, 0.6);
    } catch (e) { status('Could not load ' + inst.sample + ': ' + e.message); renderInst(); }
  });
  sec.append(el('div', { class: 'irow' }, sel,
    el('button', { onclick: () => pickAudio(f => importAudio(f, ch)), title: 'Copy an audio file into your Samples folder and use it here' }, 'IMPORT AUDIO...'),
    el('button', { onclick: () => api.reveal('samples').catch(() => {}) }, 'FOLDER')));
  if (!inst.sample) { sec.append(el('div', { class: 'lbl' }, 'Pick a file from your Samples folder, import one, or drag an audio file onto the window.')); return sec; }
  const info = sampleInfo(inst.sample);
  if (!info) {
    sec.append(el('div', { class: 'lbl' }, 'Loading ' + inst.sample + '...'));
    loadSample(inst.sample).then(() => { if (app.selChannel() === ch) renderInst(); }).catch(e => status('Could not load sample: ' + e.message));
    return sec;
  }
  const cv = el('canvas', { class: 'sampwave', width: 620, height: 84, title: 'Drag the S (start), E (end) and L (loop) markers' });
  drawSampleWave(cv, info, inst);
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), f = clamp((e.clientX - r.left) / r.width, 0, 1);
    const cands = [['sStart', inst.sStart || 0], ['sEnd', inst.sEnd ?? 1]];
    if (inst.sLoop) cands.push(['sLoopStart', Math.max(inst.sLoopStart || 0, inst.sStart || 0)]);
    cands.sort((a, b) => Math.abs(a[1] - f) - Math.abs(b[1] - f));
    drag = cands[0][0]; snapshot(); cv.setPointerCapture(e.pointerId); move(e);
  });
  const move = e => {
    if (!drag) return;
    const r = cv.getBoundingClientRect(); let f = clamp((e.clientX - r.left) / r.width, 0, 1);
    if (drag === 'sStart') f = Math.min(f, (inst.sEnd ?? 1) - 0.005);
    if (drag === 'sEnd') f = Math.max(f, (inst.sStart || 0) + 0.005);
    if (drag === 'sLoopStart') f = clamp(f, inst.sStart || 0, (inst.sEnd ?? 1) - 0.005);
    inst[drag] = Math.round(f * 1000) / 1000; drawSampleWave(cv, info, inst);
  };
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', () => { if (!drag) return; drag = null; inst.preset = ''; changed('inst'); renderInst(); preview(ch.stepPitch, 0.8, 0.5); });
  const fmtLen = s => s < 1 ? Math.round(s * 1000) + ' ms' : s.toFixed(2) + ' s';
  sec.append(cv, el('div', { class: 'lbl', style: 'margin:2px 0 8px' },
    `${inst.sample}  ·  ${fmtLen(info.duration)} (playing ${fmtLen(info.duration * ((inst.sEnd ?? 1) - (inst.sStart || 0)))})  ·  ${info.channels === 1 ? 'mono' : 'stereo'}  ·  ${Math.round(info.sampleRate / 100) / 10} kHz`));
  const rootSel = el('select', { title: 'The note at which the sample plays at its original pitch' });
  for (let p = 24; p <= 108; p++) rootSel.append(el('option', { value: p }, noteName(p)));
  rootSel.value = inst.sRoot ?? 60;
  rootSel.addEventListener('change', () => { snapshot(); inst.sRoot = +rootSel.value; changed('inst'); preview(ch.stepPitch, 0.8, 0.5); });
  const detect = el('button', { title: 'Find the sample\'s pitch and tune it to the nearest note', onclick: () => {
    const r = detectPitch(info.buf, inst.sStart || 0, inst.sEnd ?? 1);
    if (!r || r.confidence <= 0.5) { status('No clear pitch found (drums and noises do not have one). Set ROOT by ear instead.'); return; }
    snapshot(); inst.sRoot = r.root; inst.tune = -r.cents; ch.stepPitch = r.root; renderInst(); changed('inst');
    status(`Sample is ${noteName(r.root)} ${r.cents >= 0 ? '+' : ''}${r.cents} cents: root set to ${noteName(r.root)}, tune ${-r.cents >= 0 ? '+' : ''}${-r.cents} cents so it sits on the scale.`);
    preview(r.root, 0.8, 0.6);
  } }, 'DETECT PITCH');
  const tog = (key, label, tip) => el('button', { class: 'toggle' + (inst[key] ? ' on' : ''), title: tip, onclick: () => { snapshot(); inst[key] = !inst[key]; changed('inst'); renderInst(); preview(ch.stepPitch, 0.8, 0.6); } }, label);
  sec.append(el('div', { class: 'irow' }, el('span', { class: 'lbl' }, 'ROOT NOTE'), rootSel, detect,
    tog('sLoop', 'LOOP', 'Keep looping while the note is held'), tog('sRev', 'REVERSE', 'Play the sample backwards')));
  sec.append(el('div', { class: 'igrid' }, control(ch, 'sStart'), control(ch, 'sEnd'), ...(inst.sLoop ? [control(ch, 'sLoopStart')] : [])));
  return sec;
}

// ===================== soundfonts (.sf2 / .dls) =====================
async function importSoundfont(f, targetCh) {
  resumeAudio();
  status(`Importing ${f.name} (${(f.size / 1048576).toFixed(1)} MB)...`);
  try {
    const bytes = await f.arrayBuffer();
    const saved = await api.uploadSoundfont(f.name, new Blob([bytes]));
    const font = addFontBytes(saved.name, bytes);
    if (!font.presets.length) { status(`${saved.name} has no playable presets.`); return; }
    status(`Loaded ${saved.name}: ${font.presets.length} preset${font.presets.length > 1 ? 's' : ''}. Pick one to play.`);
    presetPicker(font, targetCh ? { target: targetCh } : {});
  } catch (e) { status(`Could not read ${f.name}: ${e.message}`); }
}
const sfStep = p => (p.bank === 128 ? 36 : 60);
function auditionPreset(font, p) {
  const inst = soundfontInst(font.name, p.bank, p.program);
  const n = p.bank === 128 ? [36, 38, 42] : [60, 64, 67];
  n.forEach((k, i) => setTimeout(() => previewInst(inst, k), i * (p.bank === 128 ? 180 : 0)));
}
function addFontChannel(font, p) {
  snapshot();
  const ch = addChannel(app.project, 'Square 50%', p.name.slice(0, 40));
  ch.inst = soundfontInst(font.name, p.bank, p.program);
  ch.stepPitch = sfStep(p); ch.color = app.project.channels.length % 8;
  app.sel = ch.id; changed('channels'); showTab('piano');
}
function presetPicker(font, { target } = {}) {
  let chosen = target ? findPreset(font, target.inst.sfBank | 0, target.inst.sfProgram | 0) : null;
  const search = el('input', { type: 'text', placeholder: 'Search presets (name, bank or program)...', style: 'width:100%;margin-bottom:8px' });
  const list = el('div', { class: 'list', style: 'max-height:52vh' });
  const render = () => {
    list.innerHTML = '';
    const q = search.value.trim().toLowerCase();
    for (const p of font.presets) {
      if (q && !presetLabel(p).toLowerCase().includes(q)) continue;
      const li = el('div', { class: 'li' + (p === chosen ? ' sel' : '') }, el('span', {}, p.name),
        el('span', { class: 'meta' }, (p.bank === 128 ? 'DRUM KIT' : 'BANK ' + p.bank) + '  ·  PROGRAM ' + p.program));
      li.addEventListener('click', () => { chosen = p; list.querySelectorAll('.li').forEach(x => x.classList.remove('sel')); li.classList.add('sel'); auditionPreset(font, p); });
      li.addEventListener('dblclick', () => { chosen = p; use(); });
      list.append(li);
    }
    if (!list.children.length) list.append(el('div', { class: 'li lbl' }, 'No presets match.'));
  };
  search.addEventListener('input', render);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = list.querySelector('.li:not(.lbl)'); if (first) first.click(); } });
  const use = () => {
    if (!chosen) { status('Click a preset first.'); return; }
    if (target) {
      snapshot();
      const old = findPreset(font, target.inst.sfBank | 0, target.inst.sfProgram | 0);
      if (target.inst.wave !== 'soundfont' || (old && target.name === old.name) || PRESETS.some(p => p.name === target.name)) target.name = chosen.name;
      Object.assign(target.inst, { wave: 'soundfont', sfFile: font.name, sfBank: chosen.bank, sfProgram: chosen.program, preset: '' });
      target.stepPitch = sfStep(chosen);
      closeModal(); changed('channels');
      status(`Now playing ${chosen.name} from ${font.name}.`);
    } else {
      addFontChannel(font, chosen);
      status(`Added ${chosen.name}. Pick another preset to add more channels, or press DONE.`);
    }
  };
  const btns = target
    ? [el('button', { onclick: () => closeModal() }, 'CANCEL'), el('button', { onclick: use }, 'USE PRESET')]
    : [el('button', { onclick: () => closeModal() }, 'DONE'), el('button', { onclick: use }, 'ADD AS CHANNEL')];
  showModal(el('div', { style: 'width:760px' }, el('h2', {}, 'SOUNDFONT PRESETS'),
    el('p', { class: 'lbl' }, `${font.name}  ·  ${font.type}  ·  ${font.presets.length} presets  ·  ${font.sampleCount} samples. Click to hear a preset, double-click to ${target ? 'use' : 'add'} it.`),
    search, list, el('div', { class: 'btns' }, ...btns)));
  render();
  if (chosen) list.querySelector('.li.sel')?.scrollIntoView({ block: 'center' });
}
function soundfontSection(ch) {
  const inst = ch.inst;
  const sec = section('SOUNDFONT  (SF2 / DLS)');
  const sel = el('select', { style: 'min-width:240px;max-width:320px' });
  const fillSel = list => {
    sel.innerHTML = ''; sel.append(el('option', { value: '' }, '(choose a soundfont)'));
    for (const it of list) sel.append(el('option', { value: it.name }, it.name + '  (' + (it.size / 1048576).toFixed(1) + ' MB)'));
    if (inst.sfFile && !list.some(i => i.name === inst.sfFile)) sel.append(el('option', { value: inst.sfFile }, inst.sfFile + ' (missing)'));
    sel.value = inst.sfFile || '';
  };
  fillSel(inst.sfFile ? [{ name: inst.sfFile, size: getFont(inst.sfFile)?.size || 0 }] : []);
  api.soundfonts().then(fillSel).catch(() => {});
  sel.addEventListener('change', async () => {
    if (!sel.value) return;
    status('Loading ' + sel.value + '...');
    try { const font = await loadFont(sel.value); status(`${font.name}: ${font.presets.length} presets.`); presetPicker(font, { target: ch }); }
    catch (e) { status('Could not load ' + sel.value + ': ' + e.message); sel.value = inst.sfFile || ''; }
  });
  sec.append(el('div', { class: 'irow' }, sel,
    el('button', { onclick: () => pickAudio(f => importAudio(f, ch)), title: 'Copy a .sf2 or .dls file into your Soundfonts folder' }, 'IMPORT...'),
    el('button', { onclick: () => api.reveal('soundfonts').catch(() => {}) }, 'FOLDER')));
  if (!inst.sfFile) { sec.append(el('div', { class: 'lbl' }, 'Import a .sf2 or .dls file (or drag one onto the window), then pick a preset. Tip: Windows includes a General MIDI set at C:\\Windows\\System32\\drivers\\gm.dls.')); return sec; }
  const font = getFont(inst.sfFile);
  if (!font) {
    sec.append(el('div', { class: 'lbl' }, 'Loading ' + inst.sfFile + '...'));
    loadFont(inst.sfFile).then(() => { if (app.selChannel() === ch) renderInst(); }).catch(e => status('Could not load ' + inst.sfFile + ': ' + e.message));
    return sec;
  }
  const p = findPreset(font, inst.sfBank | 0, inst.sfProgram | 0);
  const i = p ? font.presets.indexOf(p) : -1;
  const step = d => {
    const q = font.presets[(Math.max(0, i) + d + font.presets.length) % font.presets.length];
    snapshot();
    const wasName = p && ch.name === p.name;
    inst.sfBank = q.bank; inst.sfProgram = q.program; if (wasName) ch.name = q.name; ch.stepPitch = sfStep(q);
    changed('channels'); auditionPreset(font, q);
  };
  sec.append(el('div', { class: 'irow' }, el('span', { class: 'lbl' }, 'PRESET'),
    el('button', { onclick: () => step(-1), title: 'Previous preset' }, '\u25C0'),
    el('button', { onclick: () => presetPicker(font, { target: ch }), style: 'min-width:280px;text-align:left' }, p ? presetLabel(p) : '(preset not in this file)'),
    el('button', { onclick: () => step(1), title: 'Next preset' }, '\u25B6')));
  sec.append(el('div', { class: 'irow' },
    el('button', { class: 'toggle' + (inst.sfEnv !== false ? ' on' : ''), title: 'Use the soundfont\'s own attack, decay and release. Turn off to shape notes with the ENVELOPE sliders instead.',
      onclick: () => { snapshot(); inst.sfEnv = inst.sfEnv === false; changed('inst'); renderInst(); preview(ch.stepPitch, 0.8, 0.6); } }, 'FONT ENVELOPE'),
    el('span', { class: 'lbl' }, inst.sfEnv !== false ? 'ENVELOPE sliders are ignored while this is on.' : 'Using the ENVELOPE sliders.')));
  sec.append(el('div', { class: 'lbl' }, `${font.type}  ·  ${font.presets.length} presets  ·  ${p ? p.regions.length + ' zones in this preset' : ''}  ·  ${(font.size / 1048576).toFixed(1)} MB`));
  return sec;
}

// ===================== channel ops =====================
async function renameChannel(ch) {
  const n = await askText('RENAME CHANNEL', ch.name);
  if (n == null || !n.trim()) return;
  snapshot(); ch.name = n.trim().slice(0, 40); changed('channels');
}
function cloneChannel(ch) {
  snapshot();
  const c = structuredClone(ch); c.id = uid(app.project, 'c'); c.name = ch.name + ' 2'; c.solo = false;
  app.project.channels.splice(app.project.channels.indexOf(ch) + 1, 0, c);
  app.sel = c.id; changed('channels');
}
function moveChannel(ch, dir) {
  const arr = app.project.channels, i = arr.indexOf(ch), j = i + dir;
  if (j < 0 || j >= arr.length) return;
  snapshot(); [arr[i], arr[j]] = [arr[j], arr[i]]; changed('channels');
}
function deleteChannel(ch) {
  if (!ch) { status('Select a channel to remove.'); return; }
  snapshot();
  const arr = app.project.channels, i = arr.indexOf(ch);
  arr.splice(i, 1);
  for (const p of app.project.patterns) delete p.notes[ch.id];
  app.sel = arr[Math.min(i, arr.length - 1)]?.id || null;
  changed('channels'); updateRemoveButtons();
  status(`Removed channel "${ch.name}". Press Ctrl+Z to bring it back.`);
}
// ===================== instrument folders + add-channel browser =====================
// Your own folders live in the preferences as [{ name, items }]. An item is { p: preset name } for a built-in
// sound, or { f: soundfont file, b: bank, g: program, n: name } for a soundfont preset. An instrument sits in one
// place at a time: moving it into a folder takes it out of its original one, and removing the folder puts it back.
function instFolders() {
  const ok = Array.isArray(app.prefs.instFolders) ? app.prefs.instFolders.filter(f => f && typeof f.name === 'string' && Array.isArray(f.items)) : [];
  app.prefs.instFolders = ok;
  return ok;
}
const itemKey = it => it.p ? 'p/' + it.p : `s/${it.b}/${it.g}/${it.f}`;
const folderOf = it => instFolders().find(f => f.items.some(x => itemKey(x) === itemKey(it))) || null;
function moveToFolder(it, folder) {
  const key = itemKey(it);
  for (const f of instFolders()) f.items = f.items.filter(x => itemKey(x) !== key);
  if (folder) folder.items.push(it);
  savePrefs();
  renderInst(); // its preset menu is grouped by the same folders
}
// Built-in presets as [folder name, presets]: your folders first, then the original categories.
function presetGroups() {
  const groups = instFolders().map(f => [f.name, f.items.filter(it => it.p).map(it => presetInfo(it.p)).filter(Boolean)]);
  for (const cat of PRESET_CATEGORIES) groups.push([cat, PRESETS.filter(p => p.cat === cat && !folderOf({ p: p.name }))]);
  return groups.filter(g => g[1].length);
}

const openFolders = new Set(); // folders left open, until ChipTune closes
function openPresetBrowser() {
  let chosen = null, fonts = null, closed = false, adding = false;
  const fontErrors = new Map();
  const search = el('input', { type: 'text', placeholder: 'Search instruments...', style: 'width:100%;margin-bottom:8px' });
  const list = el('div', { class: 'list folders' });
  const moveSel = el('select', { title: 'Put the selected instrument in a folder (you can also drag it onto one)' });
  const isChosen = it => chosen && itemKey(chosen) === itemKey(it);
  const nameOf = it => it.p || it.n;

  const fetchFont = async name => {
    fontErrors.delete(name);
    try { await loadFont(name); } catch (e) { fontErrors.set(name, e.message); }
    if (!closed) render();
  };
  const audition = async it => {
    if (it.p) { previewInst(makeInst(it.p), presetInfo(it.p)?.stepPitch ?? 60); return; }
    resumeAudio();
    try {
      const font = await loadFont(it.f), p = findPreset(font, it.b, it.g);
      if (p && !closed && isChosen(it)) auditionPreset(font, p);
    } catch (e) { status(`Could not load ${it.f}: ${e.message}`); }
  };
  const pick = (it, row) => {
    chosen = it;
    list.querySelectorAll('.li.sel').forEach(x => x.classList.remove('sel'));
    row.classList.add('sel');
    fillMove();
  };
  const itemRow = (it, meta) => {
    const row = el('div', { class: 'li pi' + (isChosen(it) ? ' sel' : ''), draggable: 'true' },
      el('span', {}, nameOf(it).toUpperCase()), el('span', { class: 'meta' }, meta || ''));
    row.addEventListener('click', () => { pick(it, row); audition(it); });
    row.addEventListener('dblclick', () => { pick(it, row); add(); });
    row.addEventListener('dragstart', e => { pick(it, row); e.dataTransfer.setData('text/plain', nameOf(it)); e.dataTransfer.effectAllowed = 'move'; });
    return row;
  };
  const move = (it, folder) => {
    moveToFolder(it, folder);
    if (folder) openFolders.add('u/' + folder.name);
    status(folder ? `Moved ${nameOf(it)} to ${folder.name}.` : `Moved ${nameOf(it)} back to its original folder.`);
    render();
  };
  // One folder: a header that opens and closes it, then its rows. `user` is set for your own folders.
  const folderRows = (key, name, count, rows, { user, onOpen, searching } = {}) => {
    const open = searching || openFolders.has(key);
    const head = el('div', { class: 'li folder' + (open ? ' open' : ''), 'data-folder': key },
      el('span', { class: 'fname' }, el('i', { class: 'ficon' }), name.toUpperCase()),
      user ? el('span', { class: 'fbtns' },
        el('button', { title: 'Rename this folder', onclick: e => { e.stopPropagation(); editFolder(user); } }, 'RENAME'),
        el('button', { title: 'Remove this folder. Its instruments go back to their original folders.', onclick: e => { e.stopPropagation(); removeFolder(user); } }, 'REMOVE')) : null,
      el('span', { class: 'meta' }, count));
    head.addEventListener('click', () => {
      if (searching) return;
      if (open) openFolders.delete(key); else { openFolders.add(key); if (onOpen) onOpen(); }
      render();
    });
    if (user) {
      head.addEventListener('dragover', e => { if (chosen && !e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; head.classList.add('drop'); } });
      head.addEventListener('dragleave', () => head.classList.remove('drop'));
      head.addEventListener('drop', e => { if (chosen && !e.dataTransfer.files.length) { e.preventDefault(); move(chosen, user); } });
    }
    list.append(head);
    if (open) list.append(...rows());
  };
  const note = text => el('div', { class: 'li lbl note' }, text);

  const render = () => {
    const top = list.scrollTop, q = search.value.trim().toLowerCase(), searching = !!q;
    const hit = (...words) => !q || words.some(w => String(w).toLowerCase().includes(q));
    list.innerHTML = '';
    for (const f of instFolders()) {
      const items = f.items.filter(it => (it.p ? presetInfo(it.p) : true) && hit(nameOf(it), f.name));
      if (searching && !items.length) continue;
      folderRows('u/' + f.name, f.name, items.length, () => items.length
        ? items.map(it => itemRow(it, it.p ? presetInfo(it.p).cat : it.f + (fonts && !fonts.some(x => x.name === it.f) ? ' (missing)' : '')))
        : [note('Empty. Drag instruments here, or select one and use MOVE TO.')], { user: f, searching });
    }
    for (const cat of PRESET_CATEGORIES) {
      const items = PRESETS.filter(p => p.cat === cat && hit(p.name, cat)).map(p => ({ p: p.name })).filter(it => !folderOf(it));
      if (!items.length) continue;
      folderRows('c/' + cat, cat, items.length, () => items.map(it => itemRow(it)), { searching });
    }
    let unread = 0;
    for (const file of fonts || []) {
      const font = getFont(file.name), key = 'f/' + file.name, err = fontErrors.get(file.name);
      const title = file.name.replace(/\.[^.]+$/, '');
      const all = font ? font.presets.map(p => ({ f: file.name, b: p.bank, g: p.program, n: p.name })).filter(it => !folderOf(it)) : [];
      const items = all.filter(it => hit(it.n, file.name));
      if (searching && !font && !err) unread++;
      if (searching && !items.length) continue;
      const count = font ? items.length : (file.size / 1048576).toFixed(1) + ' MB';
      folderRows(key, title, 'SOUNDFONT  ·  ' + count, () => {
        if (err) return [note('Could not read this file: ' + err)];
        if (!font) return [note('Loading...')];
        if (!items.length) return [note(font.presets.length ? 'All of its presets are in your folders.' : 'This file has no playable presets.')];
        return items.map(it => itemRow(it, (it.b === 128 ? 'DRUM KIT' : 'BANK ' + it.b) + '  ·  PROGRAM ' + it.g));
      }, { onOpen: () => { if (!font) fetchFont(file.name); }, searching });
    }
    if (searching) {
      if (!list.children.length) list.append(note('No instruments match.'));
      if (unread) list.append(note(`${unread} soundfont${unread > 1 ? 's are' : ' is'} not searched yet. Open ${unread > 1 ? 'their folders' : 'its folder'} once to include ${unread > 1 ? 'them' : 'it'}.`));
    } else if (fonts && !fonts.length) list.append(note('Soundfonts you put in the Soundfonts folder (.sf2, .dls) appear here as folders.'));
    list.scrollTop = top;
    fillMove();
  };
  const fillMove = () => {
    const cur = chosen && folderOf(chosen);
    moveSel.innerHTML = '';
    moveSel.append(el('option', { value: '' }, 'MOVE TO...'));
    instFolders().forEach((f, i) => { if (f !== cur) moveSel.append(el('option', { value: i }, f.name)); });
    if (cur) moveSel.append(el('option', { value: 'home' }, '(original folder)'));
    moveSel.append(el('option', { value: 'new' }, '+ New folder...'));
    moveSel.disabled = !chosen;
  };
  moveSel.addEventListener('change', () => {
    const v = moveSel.value;
    if (!chosen || !v) return;
    if (v === 'new') editFolder(null, chosen);
    else move(chosen, v === 'home' ? null : instFolders()[+v]);
  });
  // Make a folder (optionally with a first instrument in it) or rename one, then come back to this list.
  const editFolder = async (folder, firstItem) => {
    const n = (await askText(folder ? 'RENAME FOLDER' : 'NEW FOLDER', folder ? folder.name : 'My Folder'))?.trim().slice(0, 40);
    if (n && n !== folder?.name) {
      if (instFolders().some(f => f !== folder && f.name.toLowerCase() === n.toLowerCase())) status(`You already have a folder called "${n}".`);
      else {
        if (folder) { if (openFolders.delete('u/' + folder.name)) openFolders.add('u/' + n); folder.name = n; }
        else { folder = { name: n, items: [] }; instFolders().push(folder); openFolders.add('u/' + n); }
        if (firstItem) moveToFolder(firstItem, folder); else { savePrefs(); renderInst(); }
        status(`Folder "${n}" saved.`);
      }
    }
    openPresetBrowser();
  };
  const removeFolder = folder => {
    app.prefs.instFolders = instFolders().filter(f => f !== folder);
    openFolders.delete('u/' + folder.name);
    savePrefs(); renderInst(); render();
    status(`Removed folder "${folder.name}". Its instruments are back in their original folders.`);
  };
  const add = async () => {
    if (!chosen) { status('Click an instrument first.'); return; }
    if (adding) return;
    const it = chosen;
    if (it.p) {
      snapshot();
      const ch = addChannel(app.project, it.p);
      app.sel = ch.id; closeModal(); changed('channels');
      status(`Added ${it.p}.`);
      return;
    }
    adding = true;
    try {
      const font = await loadFont(it.f), p = findPreset(font, it.b, it.g);
      if (closed) return;
      if (!p) { status(`${it.n} is not in ${it.f} any more.`); return; }
      closeModal(); addFontChannel(font, p);
      status(`Added ${p.name} from ${font.name}.`);
    } catch (e) { status(`Could not load ${it.f}: ${e.message}`); } finally { adding = false; }
  };

  search.addEventListener('input', render);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = list.querySelector('.pi'); if (first) first.click(); } });
  showModal(el('div', { style: 'width:min(760px, calc(100vw - 120px))' }, el('h2', {}, 'ADD A CHANNEL'),
    el('p', { class: 'lbl' }, 'Click a folder to open it and an instrument to hear it. Double-click (or ADD) to add it.'), search, list,
    el('div', { class: 'btns' },
      el('button', { onclick: () => { closeModal(); pickAudio(f => importAudio(f, null)); }, title: 'Turn an audio file or a SoundFont (SF2/DLS) into instruments' }, 'IMPORT...'),
      el('button', { onclick: () => editFolder(null), title: 'Make a folder for your favourite instruments' }, '+ NEW FOLDER'), moveSel,
      el('span', { style: 'flex:1' }),
      el('button', { onclick: closeModal }, 'CANCEL'), el('button', { onclick: add }, 'ADD'))),
  () => { closed = true; });
  render();
  api.soundfonts().then(l => {
    if (closed) return;
    fonts = l; render();
    for (const f of l) if (openFolders.has('f/' + f.name) && !getFont(f.name)) fetchFont(f.name);
  }).catch(e => status('Could not read the Soundfonts folder: ' + e.message));
}

// ===================== pattern ops =====================
function newPatternOp() {
  snapshot();
  const cur = app.curPattern();
  const p = addPattern(app.project, null, cur ? cur.bars : 1);
  app.patId = p.id; changed('pattern'); setPattern(p.id, true);
}
function clonePatternOp() {
  const cur = app.curPattern(); if (!cur) return;
  snapshot();
  const p = structuredClone(cur); p.id = uid(app.project, 'p'); p.name = cur.name + ' copy';
  app.project.patterns.splice(app.project.patterns.indexOf(cur) + 1, 0, p);
  changed('pattern'); setPattern(p.id, true);
}
async function renamePatternOp() {
  const cur = app.curPattern(); if (!cur) return;
  const n = await askText('RENAME PATTERN', cur.name);
  if (n == null || !n.trim()) return;
  snapshot(); cur.name = n.trim().slice(0, 40); changed('pattern');
}
function deletePatternOp() {
  const cur = app.curPattern(); if (!cur) return;
  if (app.project.patterns.length <= 1) { status('A song needs at least one pattern. Use + NEW first, then remove this one.'); return; }
  snapshot();
  const i = app.project.patterns.indexOf(cur);
  app.project.patterns.splice(i, 1);
  const before = app.project.playlist.clips.length;
  app.project.playlist.clips = app.project.playlist.clips.filter(c => c.pat !== cur.id);
  const removedClips = before - app.project.playlist.clips.length;
  app.patId = app.project.patterns[Math.max(0, i - 1)].id;
  changed('pattern'); setPattern(app.patId);
  status(`Removed pattern "${cur.name}"${removedClips ? ` and its ${removedClips} playlist clip${removedClips > 1 ? 's' : ''}` : ''}. Press Ctrl+Z to bring it back.`);
}

// ===================== modals =====================
let modalClose = null;
function showModal(content, onClose) {
  const box = $('#modalBox'); box.innerHTML = ''; box.append(content);
  $('#modal').classList.remove('hidden');
  modalClose = onClose || null;
  const first = box.querySelector('input[type=text]'); if (first) setTimeout(() => { first.focus(); first.select(); }, 0);
}
function closeModal() { $('#modal').classList.add('hidden'); const f = modalClose; modalClose = null; if (f) f(); }
const modalOpen = () => !$('#modal').classList.contains('hidden');
function askText(title, value = '') {
  return new Promise(res => {
    let done = false;
    const inp = el('input', { type: 'text', value, style: 'width:100%' });
    const ok = () => { done = true; closeModal(); res(inp.value); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); e.stopPropagation(); if (e.key === 'Escape') closeModal(); });
    showModal(el('div', {}, el('h2', {}, title), inp,
      el('div', { class: 'btns' }, el('button', { onclick: () => closeModal() }, 'CANCEL'), el('button', { onclick: ok }, 'OK'))),
    () => { if (!done) res(null); });
  });
}
function askConfirm(msg, yes = 'YES', no = 'NO') {
  return new Promise(res => {
    let done = false;
    showModal(el('div', {}, el('h2', {}, msg),
      el('div', { class: 'btns' }, el('button', { onclick: () => closeModal() }, no), el('button', { onclick: () => { done = true; closeModal(); res(true); } }, yes))),
    () => { if (!done) res(false); });
  });
}

// ===================== file operations =====================
async function confirmDiscard() {
  if (!app.dirty) return true;
  return askConfirm('You have unsaved changes. Throw them away?', 'DISCARD', 'KEEP');
}
function loadProject(data, fileName) {
  stop();
  app.project = normalizeProject(data);
  app.fileName = fileName || null;
  app.sel = null; app.patId = null;
  afterReplace(true);
  app.dirty = false;
  pianoRoll.scrollToNotes();
  updateTitle();
}
async function newDialog() {
  const list = el('div', { class: 'list' });
  let chosen = 0;
  TEMPLATES.forEach((t, i) => {
    const li = el('div', { class: 'li' + (i === 0 ? ' sel' : '') }, el('span', {}, t.name.toUpperCase()), el('span', { class: 'meta' }, t.desc));
    li.addEventListener('click', () => { list.querySelectorAll('.li').forEach(x => x.classList.remove('sel')); li.classList.add('sel'); chosen = i; });
    li.addEventListener('dblclick', () => { chosen = i; go(); });
    list.append(li);
  });
  const go = async () => {
    closeModal();
    if (!await confirmDiscard()) return;
    loadProject(TEMPLATES[chosen].make(), null);
    status(chosen === 0 ? 'New empty project.' : 'Demo loaded. Press SPACE (song mode) to listen.');
    if (chosen > 0) setMode('song');
  };
  showModal(el('div', { style: 'width:760px' }, el('h2', {}, 'NEW PROJECT'), list,
    el('div', { class: 'btns' }, el('button', { onclick: closeModal }, 'CANCEL'), el('button', { onclick: go }, 'CREATE'))));
}
async function openDialog() {
  let items = [];
  try { items = await api.list(); } catch (e) { status('Could not read the projects folder: ' + e.message); }
  const list = el('div', { class: 'list' });
  let chosen = null;
  if (!items.length) list.append(el('div', { class: 'li lbl' }, 'No saved projects yet.'));
  for (const it of items) {
    const li = el('div', { class: 'li' }, el('span', {}, it.name), el('span', { class: 'meta' }, new Date(it.modified).toLocaleString()));
    li.addEventListener('click', () => { list.querySelectorAll('.li').forEach(x => x.classList.remove('sel')); li.classList.add('sel'); chosen = it.name; });
    li.addEventListener('dblclick', () => { chosen = it.name; go(); });
    list.append(li);
  }
  const go = async () => {
    if (!chosen) return;
    closeModal();
    if (!await confirmDiscard()) return;
    try {
      const data = await api.load(chosen);
      loadProject(data, chosen === '_autosave' ? null : chosen);
      status(`Opened "${chosen}".`);
    } catch (e) { status('Could not open: ' + e.message); }
  };
  showModal(el('div', { style: 'width:640px' }, el('h2', {}, 'OPEN PROJECT'), list,
    el('div', { class: 'btns' },
      el('button', { onclick: () => api.reveal('projects').catch(() => {}) }, 'SHOW FOLDER'),
      el('button', { onclick: () => { closeModal(); $('#importFile').click(); } }, 'FROM FILE...'),
      el('span', { style: 'flex:1' }),
      el('button', { onclick: closeModal }, 'CANCEL'), el('button', { onclick: go }, 'OPEN'))));
}
async function save() {
  if (!app.fileName) return saveAs();
  try {
    app.project.name = app.fileName;
    const r = await api.save(app.fileName, app.project);
    app.dirty = false; updateTitle();
    status(`Saved to ${r.path || app.fileName}.`);
  } catch (e) { status('Save failed: ' + e.message); }
}
async function saveAs() {
  const n = cleanName(await askText('SAVE PROJECT AS', app.fileName || app.project.name || 'My Song'));
  if (!n) return;
  if (n.startsWith('_')) { status('Names starting with _ are reserved.'); return; }
  try {
    const items = await api.list();
    if (items.some(i => i.name.toLowerCase() === n.toLowerCase()) && n !== app.fileName) {
      if (!await askConfirm(`"${n}" already exists. Overwrite it?`, 'OVERWRITE', 'CANCEL')) return;
    }
  } catch (e) { /* ignore */ }
  app.fileName = n;
  return save();
}
function downloadCopy() {
  const blob = new Blob([JSON.stringify(app.project, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: (app.fileName || app.project.name || 'song') + '.chiptune' });
  document.body.append(a); a.click(); a.remove();
}
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (isModuleFile(f.name)) { importModule(f); return; }
  if (!await confirmDiscard()) return;
  try {
    const data = JSON.parse(await f.text());
    loadProject(data, null);
    app.project.name = f.name.replace(/\.(chiptune|mmproj|json)$/i, '');
    app.dirty = true; updateTitle();
    status('Imported. Save it to keep it in your projects folder.');
  } catch (err) { status('That file could not be read: ' + err.message); }
});
// ---- tracker modules (.mod .xm .it .ftm) -> a new ChipTune project
function pickModule() {
  const inp = $('#moduleFile');
  inp.onchange = () => { const f = inp.files[0]; inp.value = ''; if (f) importModule(f); };
  inp.click();
}
function chooseSong(names) {
  return new Promise(resolve => {
    const pick = i => { resolve(i); closeModal(); }; // resolve first: closing the dialog also reports a cancel
    showModal(el('div', { style: 'width:480px' }, el('h2', {}, 'WHICH SONG?'),
      el('p', {}, 'This FamiTracker module holds ' + names.length + ' songs. Pick one to import:'),
      el('div', { style: 'margin-top:10px;max-height:50vh;overflow:auto' }, ...names.map((n, i) =>
        el('button', { style: 'display:block;width:100%;text-align:left;margin:5px 0;padding:6px 12px', onclick: () => pick(i) }, `${i + 1}.  ${n || 'Untitled'}`))),
      el('div', { class: 'btns' }, el('button', { onclick: () => pick(-1) }, 'CANCEL'))), () => resolve(-1));
  });
}
async function importModule(file) {
  if (!await confirmDiscard()) return;
  const base = cleanName(file.name.replace(/\.[^.]+$/, '')) || 'Module';
  try {
    status('Reading ' + file.name + '...');
    const buf = await file.arrayBuffer();
    let track = 0;
    const songs = moduleSongs(file.name, buf);
    if (songs) { track = await chooseSong(songs); if (track < 0) { status('Import cancelled.'); return; } }
    const res = moduleToProject(readModule(file.name, buf, { track }), base);
    resumeAudio();
    let n = 0;
    for (const s of res.samples) { // the module's samples go into the Samples folder as WAV files
      status(`Saving samples... ${++n}/${res.samples.length}`);
      const saved = await api.uploadSample(s.file, new Blob([s.wav]));
      if (saved.name !== s.file) s.ch.inst.sample = saved.name;
      await addSampleBytes(saved.name, s.wav.slice(0));
    }
    loadProject(res.project, null);
    app.project.name = res.project.name || base;
    app.dirty = true; updateTitle();
    setMode('song'); showTab('playlist');
    const i = res.info, mins = Math.floor(i.seconds / 60), secs = Math.round(i.seconds % 60);
    status(`Imported ${i.format} "${app.project.name}": ${i.channels} instrument${i.channels === 1 ? '' : 's'}, ${i.patterns} pattern${i.patterns === 1 ? '' : 's'}, ${mins}:${String(secs).padStart(2, '0')} at ${app.project.bpm} BPM.` +
      (i.warnings.length ? ' Note: ' + i.warnings.join('; ') + '.' : '') + ' Press SPACE to play, Ctrl+S to save.');
  } catch (err) { status('Could not import ' + file.name + ': ' + err.message); console.warn(err); }
}
async function exportDialog() {
  const name = el('input', { type: 'text', value: cleanName(app.fileName || app.project.name || 'My Song'), style: 'width:100%' });
  const scope = el('select');
  scope.append(el('option', { value: 'song' }, 'WHOLE SONG (PLAYLIST)'), el('option', { value: 'pattern' }, 'CURRENT PATTERN'));
  scope.value = app.project.playlist.clips.length ? 'song' : 'pattern';
  const msg = el('p', { class: 'lbl' }, 'Renders a 44.1 kHz 16-bit stereo WAV into the Exports folder.');
  const btns = el('div', { class: 'btns' });
  const go = async () => {
    const fname = cleanName(name.value) || 'export';
    btns.querySelectorAll('button').forEach(b => b.disabled = true);
    msg.className = 'blink'; msg.textContent = 'Rendering...';
    try {
      const buf = await renderOffline(structuredClone(app.project), scope.value, app.patId);
      const { blob } = encodeWav(buf);
      let path = null;
      try { path = (await api.exportWav(fname, blob)).path; }
      catch (e) {
        const a = el('a', { href: URL.createObjectURL(blob), download: fname + '.wav' }); document.body.append(a); a.click(); a.remove();
      }
      msg.className = '';
      msg.textContent = path ? 'Saved: ' + path : 'Downloaded ' + fname + '.wav';
      btns.innerHTML = '';
      if (path) btns.append(el('button', { onclick: () => api.reveal('exports', fname + '.wav').catch(() => {}) }, 'SHOW IN FOLDER'));
      btns.append(el('button', { onclick: closeModal }, 'OK'));
      status('Exported ' + fname + '.wav (' + buf.duration.toFixed(1) + 's).');
    } catch (e) {
      msg.className = ''; msg.textContent = 'Export failed: ' + e.message;
      btns.querySelectorAll('button').forEach(b => b.disabled = false);
    }
  };
  btns.append(el('button', { onclick: closeModal }, 'CANCEL'), el('button', { onclick: go }, 'RENDER'));
  showModal(el('div', { style: 'width:560px' }, el('h2', {}, 'EXPORT WAV'),
    el('p', {}, 'FILE NAME'), name, el('p', {}, 'WHAT TO RENDER'), scope, msg, btns));
}
function helpDialog() {
  const rows = [
    ['SPACE', 'Play / stop'], ['PAT / SONG', 'Loop the current pattern, or play the playlist'],
    ['CTRL+S / CTRL+SHIFT+S', 'Save / Save as'], ['CTRL+O', 'Open project'], ['CTRL+N', TEMPLATES.length > 1 ? 'New project / demos' : 'New project'],
    ['CTRL+E', 'Export WAV'], ['CTRL+Z / CTRL+Y', 'Undo / Redo'], ['F5 / F7', 'Playlist / Piano roll'],
    ['Z..M, Q..P', 'Play the selected instrument with your keyboard'], ['PAGE UP / DOWN', 'Keyboard octave'],
    ['PIANO ROLL', 'Click: add note. Drag: move. Drag right edge: resize. Right-click: delete.'],
    ['', 'Ctrl+drag: box select. Arrows: move/transpose (Shift = octave). Ctrl+C / Ctrl+V: copy, paste after.'],
    ['', 'Ctrl+wheel: zoom. Shift+wheel: scroll sideways. Bottom lane: drag velocity.'],
    ['', 'SLIDE: new notes are slide notes (like FL Studio). Alt+click a note: switch slide / normal.'],
    ['', 'Tracker songs (FTM, IT, MOD, XM): FILE > Import tracker module, or drag the file in.'],
    ['CHANNEL RACK', 'Click/drag steps to paint drums. LED: mute (right-click: solo). Double-click name: rename.'],
    ['PLAYLIST', 'Click: place current pattern. Drag: move. Right-click: remove. Double-click: edit. Click ruler: start point.'],
    ['SLIDERS', 'Double-click any instrument slider to reset it.'],
  ];
  const t = el('table', { class: 'keys' }, ...rows.map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))));
  showModal(el('div', { style: 'width:900px' }, el('h2', {}, 'HOW TO MAKE MUSIC'), t,
    el('p', { class: 'lbl', style: 'margin-top:14px' }, (TEMPLATES.length > 1 ? 'Tip: start from a demo (FILE > NEW), then swap presets.' : 'Tip: start a new project (FILE > NEW), then try different presets.') + ' The THRONE ROOM presets are slow and echoey; the BATTLE KING presets are driven and dramatic.'),
    el('div', { class: 'btns' }, el('button', { onclick: closeModal }, 'OK'))));
}
async function aboutDialog() {
  let info = {};
  try { info = await api.info(); } catch (e) { /* */ }
  showModal(el('div', { style: 'width:560px' }, el('h2', {}, '\u266A CHIPTUNE'),
    el('p', {}, 'An open-source music maker'),
    el('p', {}, 'Supports FL sound fonts'),
    el('p', {}, 'Created by: ', el('a', { href: 'https://www.youtube.com/@bubberiffic', class: 'extlink', title: 'https://www.youtube.com/@bubberiffic',
      onclick: e => { e.preventDefault(); api.openLink('youtube').catch(err => status('Could not open the link: ' + err.message)); } }, 'Bubberiffic')),
    el('p', { class: 'lbl' }, 'Projects: ' + (info.projects || '?')),
    el('p', { class: 'lbl' }, 'Exports: ' + (info.exports || '?')),
    el('div', { class: 'btns' }, el('button', { onclick: closeModal }, 'OK'))));
}
// Demo songs are optional: only builds that embed js/demos.js have them.
async function loadDemos() {
  try {
    const info = await api.info();
    if (!info.demos) return;
    const { DEMOS } = await import('./demos.js');
    TEMPLATES.push(...DEMOS);
  } catch (e) { /* no demos in this build */ }
}
async function welcomeDialog() {
  const btn = (label, fn) => el('button', { style: 'display:block;width:100%;text-align:left;margin:6px 0;padding:6px 12px', onclick: () => { closeModal(); resumeAudio(); fn(); } }, label);
  showModal(el('div', { style: 'width:560px' },
    el('h2', {}, '\u266A CHIPTUNE'),
    el('p', {}, 'What would you like to do?'),
    el('div', { style: 'margin-top:14px' },
      btn('\u25B6 START EMPTY', () => status('New empty project.')),
      btn('\u25B6 OPEN A SAVED PROJECT', openDialog),
      btn('\u25B6 IMPORT A TRACKER SONG  (FTM, IT, MOD, XM)', pickModule),
      ...TEMPLATES.slice(1).map(t => btn(`\u25B6 DEMO: ${t.name.toUpperCase()}  (${t.short})`, () => { loadProject(t.make(), null); setMode('song'); status('Demo loaded. Press SPACE to listen.'); })),
      btn('\u25B6 HOW DOES THIS WORK?', helpDialog))));
}

// ===================== preferences / skins =====================
const SKIN_LIST = [
  { id: 'aero-pixel', name: 'FRUTIGER AERO (DEFAULT)', desc: 'Glossy glass and orbs in the classic black, white, yellow and orange.', sv: 'sv-pixel' },
  { id: 'aero', name: 'FRUTIGER AERO ORANGE', desc: 'Glossy glass panels in warm orange light.', sv: 'sv-orange' },
  { id: 'aero-green', name: 'FRUTIGER AERO DARK GREEN', desc: 'Dark emerald glass with glowing lime highlights.', sv: 'sv-green' },
  { id: 'aero-blue', name: 'FRUTIGER AERO BLUE', desc: 'Classic sky-blue glass, white panels, aqua buttons.', sv: 'sv-blue' },
  { id: 'aero-lime', name: 'FRUTIGER AERO LIGHT GREEN', desc: 'Bright spring-green glass, white panels, grassy buttons.', sv: 'sv-lime' },
  { id: 'aero-purple', name: 'FRUTIGER AERO LIGHT PURPLE', desc: 'Soft lavender glass, white panels, violet buttons.', sv: 'sv-purple' },
  { id: 'aero-crimson', name: 'FRUTIGER AERO CRIMSON', desc: 'Deep crimson glass with glowing rose-red highlights.', sv: 'sv-crimson' },
  { id: 'default', name: 'PIXEL', desc: 'The original flat black and white 8-bit pixel look.' },
];
app.prefs = { skin: 'aero-pixel' };
function applySkin(id) {
  if (!SKIN_LIST.some(s => s.id === id)) id = 'aero-pixel';
  app.prefs.skin = id;
  document.body.classList.toggle('aero', id.startsWith('aero'));
  document.body.classList.toggle('aero-green', id === 'aero-green');
  document.body.classList.toggle('aero-blue', id === 'aero-blue');
  document.body.classList.toggle('aero-lime', id === 'aero-lime');
  document.body.classList.toggle('aero-purple', id === 'aero-purple');
  document.body.classList.toggle('aero-crimson', id === 'aero-crimson');
  document.body.classList.toggle('aero-pixel', id === 'aero-pixel');
  setCanvasSkin(id);
  pianoRoll.resize(); playlist.resize();
  renderRack(); renderInst();
}
async function loadPrefs() {
  let p = null;
  try { p = await api.getSettings(); } catch (e) { /* offline */ }
  if (!p || !p.skin) { try { p = JSON.parse(localStorage.getItem('chiptunePrefs') || 'null'); } catch (e) { /* */ } }
  if (p) Object.assign(app.prefs, p);
  applySkin(app.prefs.skin);
}
async function savePrefs() {
  try { localStorage.setItem('chiptunePrefs', JSON.stringify(app.prefs)); } catch (e) { /* */ }
  try { await api.saveSettings(app.prefs); } catch (e) { status('Could not save preferences: ' + e.message); }
}
function prefsDialog() {
  const original = app.prefs.skin;
  let chosen = original;
  const cards = el('div', { class: 'skincards' });
  const paint = () => cards.querySelectorAll('.skincard').forEach(c => c.classList.toggle('sel', c.dataset.id === chosen));
  for (const s of SKIN_LIST) {
    const card = el('div', { class: 'skincard', 'data-id': s.id },
      el('div', { class: 'skinprev ' + (s.sv ? 'skinprev-aero ' + s.sv : 'skinprev-' + s.id) },
        el('span', { class: 'sp-bar' }, '♪ CHIPTUNE'),
        el('span', { class: 'sp-btn on' }, '▶'), el('span', { class: 'sp-btn' }, 'PAT'), el('span', { class: 'sp-btn' }, 'SONG'),
        el('span', { class: 'sp-steps' }, ...[1, 0, 0, 0, 1, 0, 1, 0].map(on => el('i', { class: on ? 'on' : '' })))),
      el('div', { class: 'skinname' }, s.name), el('div', { class: 'lbl' }, s.desc));
    card.addEventListener('click', () => { chosen = s.id; paint(); applySkin(s.id); });
    cards.append(card);
  }
  paint();
  let saved = false;
  showModal(el('div', { style: 'width:min(1080px, calc(100vw - 120px))' }, el('h2', {}, 'PREFERENCES'),
    el('p', {}, 'SKIN'), cards,
    el('p', { class: 'lbl', style: 'margin-top:10px' }, 'Click a skin to preview it. It only changes the look; your songs sound the same.'),
    el('div', { class: 'btns' },
      el('button', { onclick: () => closeModal() }, 'CANCEL'),
      el('button', { onclick: () => { saved = true; closeModal(); savePrefs(); status('Skin set to ' + SKIN_LIST.find(s => s.id === chosen).name.toLowerCase() + '.'); } }, 'OK'))),
  () => { if (!saved) applySkin(original); });
}

// ===================== menus =====================
const MENUS = {
  file: [['New project...', 'Ctrl+N', newDialog], ['Open...', 'Ctrl+O', openDialog], ['Save', 'Ctrl+S', save], ['Save as...', 'Ctrl+Shift+S', saveAs], '-',
    ['Open file from anywhere...', '', () => $('#importFile').click()], ['Download a copy (.chiptune)', '', downloadCopy], '-',
    ['Import audio / soundfont...', '', () => pickAudio(f => importAudio(f, null))], ['Import tracker module (FTM, IT, MOD, XM)...', '', pickModule], ['Show samples folder', '', () => api.reveal('samples').catch(e => status(e.message))],
    ['Show soundfonts folder', '', () => api.reveal('soundfonts').catch(e => status(e.message))], '-',
    ['Export WAV...', 'Ctrl+E', exportDialog], '-',
    ['Show projects folder', '', () => api.reveal('projects').catch(e => status('' + e.message))],
    ['Show exports folder', '', () => api.reveal('exports').catch(e => status('' + e.message))]],
  edit: [['Undo', 'Ctrl+Z', undo], ['Redo', 'Ctrl+Y', redo], '-', ['Add channel...', '', openPresetBrowser],
    ['Clear current pattern', '', async () => {
      if (!await askConfirm('Clear every note in this pattern?')) return;
      snapshot(); app.curPattern().notes = {}; changed('notes');
    }], '-', ['Preferences...', 'Ctrl+,', prefsDialog]],
  help: [['How to use', 'F1', helpDialog], ['About / folders', '', aboutDialog]],
};
function openMenu(btn) {
  const dd = $('#dropdown');
  if (!dd.classList.contains('hidden') && dd._btn === btn) { closeMenu(); return; }
  dd.innerHTML = '';
  for (const it of MENUS[btn.dataset.menu]) {
    if (it === '-') { dd.append(el('div', { class: 'sep' })); continue; }
    const [label, sc, fn] = it;
    dd.append(el('div', { class: 'item', onclick: () => { closeMenu(); fn(); } }, el('span', {}, label.toUpperCase()), el('span', { class: 'sc' }, sc.toUpperCase())));
  }
  const r = btn.getBoundingClientRect();
  dd.style.left = r.left + 'px'; dd.style.top = (r.bottom + 4) + 'px';
  dd.classList.remove('hidden'); dd._btn = btn;
  document.querySelectorAll('.menu').forEach(m => m.classList.toggle('open', m === btn));
}
// ---- CHANGE INSTRUMENT: move (or copy) notes to another channel without redrawing them
function sendNotesMenu(btn) {
  const dd = $('#dropdown');
  if (!dd.classList.contains('hidden') && dd._btn === btn) { closeMenu(); return; }
  const src = app.selChannel(), pat = app.curPattern();
  if (!src || !pat) return;
  const others = app.project.channels.filter(c => c.id !== src.id);
  if (!others.length) { status('Add another channel first (+ ADD), then CHANGE INSTRUMENT can hand these notes to it.'); return; }
  const count = pianoRoll.sel.size || (pat.notes[src.id] || []).length;
  dd.innerHTML = '';
  dd.append(el('div', { class: 'hdr' }, `${count} NOTE${count === 1 ? '' : 'S'} ${pianoRoll.sel.size ? '(SELECTED)' : '(WHOLE CHANNEL)'} \u2192`));
  for (const ch of others) {
    dd.append(el('div', { class: 'item chitem', title: `Move the notes to ${ch.name}`, onclick: () => { closeMenu(); sendNotes(ch, false); } },
      el('span', { class: 'chsw', style: `background:${T.colors[ch.color % 8]}` }),
      el('span', { class: 'chn' }, ch.name.toUpperCase()),
      el('span', { class: 'sc copy', title: `Copy the notes to ${ch.name} and keep them here too`,
        onclick: e => { e.stopPropagation(); closeMenu(); sendNotes(ch, true); } }, 'COPY')));
  }
  const r = btn.getBoundingClientRect();
  dd.style.left = Math.min(r.left, innerWidth - 260) + 'px'; dd.style.top = (r.bottom + 4) + 'px';
  dd.classList.remove('hidden'); dd._btn = btn;
}
function sendNotes(target, copy) {
  const src = app.selChannel(), pat = app.curPattern();
  if (!src || !pat || !target || target === src) return;
  const from = pat.notes[src.id] || [];
  const notes = pianoRoll.sel.size ? from.filter(n => pianoRoll.sel.has(n)) : from.slice();
  if (!notes.length) { status(`${src.name} has no notes in ${pat.name} to send.`); return; }
  snapshot();
  const to = pat.notes[target.id] || (pat.notes[target.id] = []);
  const same = (a, b) => a.p === b.p && Math.abs(a.s - b.s) < 1e-6;
  const moved = [];
  for (const n of notes) {
    const m = copy ? { ...n } : n;
    if (!copy) from.splice(from.indexOf(n), 1);
    const i = to.findIndex(o => same(o, m));
    if (i >= 0) to.splice(i, 1); // the same key at the same time is replaced, not stacked
    to.push(m); moved.push(m);
  }
  to.sort((a, b) => a.s - b.s || a.p - b.p);
  selectChannel(target.id);
  pianoRoll.sel = new Set(moved);
  changed('notes');
  status(`${copy ? 'Copied' : 'Moved'} ${moved.length} note${moved.length > 1 ? 's' : ''} from ${src.name} to ${target.name}. Ctrl+Z undoes it.`);
}
function closeMenu() { $('#dropdown').classList.add('hidden'); document.querySelectorAll('.menu').forEach(m => m.classList.remove('open')); }
document.addEventListener('pointerdown', e => { if (!e.target.closest('#dropdown') && !e.target.closest('.menu') && !e.target.closest('#sendNotes')) closeMenu(); });
document.querySelectorAll('.menu').forEach(b => b.addEventListener('click', () => openMenu(b)));

// ===================== keyboard =====================
const KEYMAP = { z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11, ',': 12, l: 13, '.': 14, ';': 15, '/': 16,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23, i: 24, '9': 25, o: 26, '0': 27, p: 28 };
const liveKeys = new Map();
function updateOctLbl() { $('#octLbl').textContent = 'KEYS: ' + noteName(app.kbBase) + ' (PGUP/PGDN)'; }
function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range'));
}
document.addEventListener('keydown', e => {
  if (modalOpen()) { if (e.key === 'Escape') closeModal(); return; }
  if (isTyping(e)) return;
  const k = e.key, lk = k.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) {
    if (lk === 's') { e.preventDefault(); e.shiftKey ? saveAs() : save(); return; }
    if (lk === 'o') { e.preventDefault(); openDialog(); return; }
    if (lk === 'n') { e.preventDefault(); newDialog(); return; }
    if (lk === 'e') { e.preventDefault(); exportDialog(); return; }
    if (lk === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (lk === 'y') { e.preventDefault(); redo(); return; }
    if (k === ',') { e.preventDefault(); prefsDialog(); return; }
  }
  if (k === 'F1') { e.preventDefault(); helpDialog(); return; }
  if (k === 'F5') { e.preventDefault(); showTab('playlist'); return; }
  if (k === 'F7') { e.preventDefault(); showTab('piano'); return; }
  if (k === ' ') { e.preventDefault(); play(); return; }
  if (app.tab === 'piano' && pianoRoll.onKey(e)) { e.preventDefault(); return; }
  if (ctrl || e.altKey) return;
  if (k === 'PageUp') { e.preventDefault(); app.kbBase = Math.min(96, app.kbBase + 12); updateOctLbl(); return; }
  if (k === 'PageDown') { e.preventDefault(); app.kbBase = Math.max(24, app.kbBase - 12); updateOctLbl(); return; }
  if (lk in KEYMAP && !e.repeat && !liveKeys.has(lk)) {
    const h = liveStart(app.kbBase + KEYMAP[lk]);
    if (h) liveKeys.set(lk, h);
  }
});
document.addEventListener('keyup', e => {
  const lk = e.key.toLowerCase();
  if (liveKeys.has(lk)) { liveStop(liveKeys.get(lk)); liveKeys.delete(lk); }
});
window.addEventListener('blur', () => { for (const h of liveKeys.values()) liveStop(h); liveKeys.clear(); });

// ===================== wire up controls =====================
function wire() {
  $('#playBtn').addEventListener('click', play);
  $('#stopBtn').addEventListener('click', stop);
  $('#loopBtn').classList.add('on');
  $('#loopBtn').addEventListener('click', () => { const b = $('#loopBtn'); b.classList.toggle('on'); if (app.transport) app.transport.loop = app.mode === 'pattern' || b.classList.contains('on'); });
  document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#bpm').addEventListener('change', () => {
    snapshot();
    app.project.bpm = clamp(Math.round(+$('#bpm').value || 120), 30, 300); $('#bpm').value = app.project.bpm;
    app.transport?.setTempo(app.project.bpm, app.project.swing); changed('master');
  });
  $('#bpm').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  for (const [id, key, lo, hi] of [['#gTrans', 'transpose', -24, 24], ['#gTune', 'tune', -100, 100]]) {
    const inp = $(id);
    inp.addEventListener('change', () => {
      snapshot(); app.project[key] = clamp(Math.round(+inp.value || 0), lo, hi); inp.value = app.project[key];
      changed('master'); preview(app.selChannel()?.stepPitch ?? 60, 0.8, 0.4);
      status(key === 'transpose' ? `Whole song transposed ${app.project.transpose >= 0 ? '+' : ''}${app.project.transpose} semitones.` : `Whole song tuned ${app.project.tune >= 0 ? '+' : ''}${app.project.tune} cents.`);
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  }
  KEY_NAMES.forEach((k, i) => $('#keySel').append(el('option', { value: i }, k)));
  for (const [id, sc] of Object.entries(SCALES)) $('#scaleSel').append(el('option', { value: id }, sc.label));
  $('#keySel').addEventListener('change', () => { app.project.scaleKey = +$('#keySel').value; app.dirty = true; updateTitle(); pianoRoll.redraw(); $('#keySel').blur(); });
  $('#scaleSel').addEventListener('change', () => { app.project.scale = $('#scaleSel').value; app.dirty = true; updateTitle(); pianoRoll.redraw(); $('#scaleSel').blur(); });
  $('#fitScale').addEventListener('click', () => {
    const pr = app.project;
    if (!pr.scale || pr.scale === 'none') { status('Pick a SCALE first, then FIT moves notes onto it.'); return; }
    const notes = pianoRoll.sel.size ? [...pianoRoll.sel] : (pianoRoll.notes || []);
    const moves = notes.filter(n => nearestInScale(pr, n.p) !== n.p);
    if (!moves.length) { status('Every note is already in ' + KEY_NAMES[pr.scaleKey] + ' ' + SCALES[pr.scale].label.toLowerCase() + '.'); return; }
    snapshot(); for (const n of moves) n.p = nearestInScale(pr, n.p);
    changed('notes'); status(`Moved ${moves.length} note${moves.length > 1 ? 's' : ''} onto ${KEY_NAMES[pr.scaleKey]} ${SCALES[pr.scale].label.toLowerCase()}.`);
  });
  // drag and drop audio files anywhere to make instruments
  window.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  window.addEventListener('drop', e => {
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    const mod = files.find(f => isModuleFile(f.name));
    if (mod) { importModule(mod); return; }
    const audio = files.filter(f => isAudioFile(f.name) || isSoundfontFile(f.name));
    if (audio.length) importAudio(audio, null);
    else status('Drop audio files (WAV, MP3, OGG, FLAC, M4A), SoundFonts (SF2, DLS) or tracker songs (FTM, IT, MOD, XM).');
  });
  bindLive($('#swing'), v => { app.project.swing = v; app.transport?.setTempo(app.project.bpm, v); changed('master', true); });
  bindLive($('#room'), v => { app.project.reverbDecay = v; changed('master', true); });
  bindLive($('#master'), v => { app.project.masterVol = v; changed('master', true); });
  $('#patSel').addEventListener('change', () => setPattern($('#patSel').value));
  $('#patPrev').addEventListener('click', () => { const ps = app.project.patterns, i = ps.indexOf(app.curPattern()); if (i > 0) setPattern(ps[i - 1].id); });
  $('#patNext').addEventListener('click', () => { const ps = app.project.patterns, i = ps.indexOf(app.curPattern()); if (i < ps.length - 1) setPattern(ps[i + 1].id); });
  $('#patAdd').addEventListener('click', newPatternOp);
  $('#patClone').addEventListener('click', clonePatternOp);
  $('#patRen').addEventListener('click', renamePatternOp);
  $('#patDel').addEventListener('click', deletePatternOp);
  $('#patBars').addEventListener('change', () => { snapshot(); app.curPattern().bars = +$('#patBars').value; changed('pattern'); });
  $('#addCh').addEventListener('click', openPresetBrowser);
  // the bar-page buttons scroll sideways with the mouse wheel when there are more than fit
  $('#barPager').addEventListener('wheel', e => { const p = e.currentTarget; if (p.scrollWidth > p.clientWidth) { e.preventDefault(); p.scrollLeft += e.deltaY + e.deltaX; } }, { passive: false });
  $('#remCh').addEventListener('click', () => deleteChannel(app.selChannel()));
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#snapSel').addEventListener('change', () => { pianoRoll.snap = +$('#snapSel').value; pianoRoll.lastLen = Math.max(pianoRoll.snap, pianoRoll.lastLen >= pianoRoll.snap ? pianoRoll.lastLen : pianoRoll.snap); $('#snapSel').blur(); });
  $('#sendNotes').addEventListener('click', e => sendNotesMenu(e.currentTarget));
  $('#slideBtn').addEventListener('click', () => {
    pianoRoll.slideMode = !pianoRoll.slideMode;
    $('#slideBtn').classList.toggle('on', pianoRoll.slideMode);
    status(pianoRoll.slideMode ? 'SLIDE on: new notes are slide notes. Place one over a playing note to bend it to that pitch (the slide note\'s length = glide time).' : 'SLIDE off: new notes are normal notes. Alt+click any note to switch it.');
  });
  $('#ghostBtn').addEventListener('click', () => { app.showGhosts = !app.showGhosts; $('#ghostBtn').classList.toggle('on', app.showGhosts); pianoRoll.redraw(); });
  $('#clearNotes').addEventListener('click', () => {
    const ch = app.selChannel(), pat = app.curPattern(); if (!ch || !pat) return;
    snapshot(); pat.notes[ch.id] = []; pianoRoll.resetSelection(); changed('notes');
  });
  $('#addTrack').addEventListener('click', () => { snapshot(); app.project.playlist.tracks = Math.min(64, app.project.playlist.tracks + 1); changed('playlist'); });
  $('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
}

function renderAll() {
  renderTransport(); renderPatbar(); renderRack(); renderInst();
  pianoRoll.redraw(); playlist.redraw(); updateTitle(); updateOctLbl();
}

// ===================== animation loop =====================
function drawScope() {
  const cv = $('#scope'), g = cv.getContext('2d');
  g.fillStyle = T.scopeBg; g.fillRect(0, 0, cv.width, cv.height);
  const an = app.engine?.analyser; if (!an) return;
  const data = new Uint8Array(an.fftSize); an.getByteTimeDomainData(data);
  let start = 0;
  for (let i = 1; i < data.length / 2; i++) if (data[i - 1] < 128 && data[i] >= 128) { start = i; break; }
  g.fillStyle = T.scopeFg;
  for (let x = 0; x < cv.width; x += 2) {
    const v = data[start + Math.floor(x * 2.2)] ?? 128;
    const y = Math.round((1 - v / 255) * (cv.height - 4)) + 1;
    g.fillRect(x, y, 2, 2);
  }
}
function loop() {
  const playing = app.transport?.playing;
  pianoRoll.frame(playing && app.mode === 'pattern');
  playlist.frame(playing && app.mode === 'song');
  updateRackPlayhead();
  drawScope();
  const pos = playing ? app.transport.position() : -1;
  $('#clock').textContent = pos >= 0 ? `${Math.floor(pos / 16) + 1}:${Math.floor((pos % 16) / 4) + 1}:${Math.floor(pos % 4) + 1}` : (app.mode === 'song' ? `${app.songStart + 1}:1:1` : '1:1:1');
  requestAnimationFrame(loop);
}

// ===================== boot =====================
const pianoRoll = new PianoRoll($('#pianoCanvas'), app);
const playlist = new Playlist($('#playlistCanvas'), app);
window.mmViews = { pianoRoll, playlist }; // for tests

async function boot() {
  try { await document.fonts.load('16px MMPixel'); } catch (e) { /* */ }
  wire();
  await loadPrefs();
  await loadDemos();
  app.sel = app.project.channels[0]?.id; app.patId = app.project.patterns[0]?.id;
  await initAudio();
  setMode('pattern');
  renderAll();
  status('Welcome. Press F1 for help.');
  requestAnimationFrame(loop);
  setInterval(() => api.heartbeat(), 10000); api.heartbeat();
  setInterval(() => { if (app.dirty) api.save('_autosave', app.project).catch(() => {}); }, 90000);
  window.addEventListener('pagehide', () => api.bye());
  window.addEventListener('beforeunload', e => { if (app.dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('pointerdown', resumeAudio, { once: false });
  if (!new URLSearchParams(location.search).has('nowelcome')) welcomeDialog();
}
boot();
