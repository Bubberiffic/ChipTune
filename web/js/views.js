// Canvas views: Piano Roll and Playlist.
import { COLORS } from './presets.js';
const AERO_COLORS = ['#e8322a', '#d9a000', '#ff7a00', '#159fd0', '#2f6fe8', '#a93ad0', '#23a843', '#8a7462'];
import { noteName, isBlack, inScale } from './project.js';
import { patternLen } from './engine.js';

const MAXP = 108, MINP = 24;
export const SKINS = {
  default: {
    font: '16px MMPixel, Consolas, monospace', fontSm: '8px MMPixel, monospace', gloss: false,
    bg: '#000', rowW: '#111', rowB: '#070707', rowLine: '#1c1c1c', rowLineC: '#3a3a3a', outside: 'rgba(0,0,0,0.55)',
    barLine: '#6a6a6a', beatLine: '#2e2e2e', stepLine: '#1a1a1a', patEnd: '#ff8a1f', ghost: 'rgba(255,255,255,0.10)',
    selFill: '#fff', selStroke: '#ffde00', noteShade: '#000', noteText: '#000', play: '#ffde00',
    rulerBg: '#000', rule: '#fff', rulerText: '#fff', rulerDim: '#555', keyW: '#e6e6e6', keyB: '#000', keyBTip: '#333',
    keyHeld: '#ffde00', keyLine: '#000', keyText: '#000', stepMark: '#ff2a2a', dim: '#888',
    plRowA: '#121212', plRowB: '#0b0b0b', plRowLine: '#222', plBar: '#4a4a4a', plBarDim: '#1f1f1f',
    headBg: '#000', headLine: '#333', headText: '#aaa', accent: '#ffde00', songStart: '#ff8a1f', curClip: '#fff', clipAlpha: 0.22,
    scopeBg: '#000', scopeFg: '#ffde00', waveBg: '#000', waveMid: '#222', colors: COLORS,
    // scroll bars copy the panel scroll bars in app.css (::-webkit-scrollbar)
    sbTrack: '#000', sbA: '#000', sbB: '#000', sbBorder: '#fff', sbBorderW: 2, sbHover: '#ffde00', sbRadius: 0,
  },
  aero: {
    font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
    bg: '#fffaf2', rowW: '#fffaf2', rowB: '#fbeedd', rowLine: '#f1dcc0', rowLineC: '#e2b989', outside: 'rgba(120,60,0,0.08)',
    barLine: '#d08a3c', beatLine: '#ecc89c', stepLine: '#f5e3cc', patEnd: '#ff7a00', ghost: 'rgba(160,90,20,0.16)',
    selFill: '#ffffff', selStroke: '#ff6a00', noteShade: '#000', noteText: '#3b2405', play: '#ff5a00',
    rulerBg: 'rgba(255,255,255,0.0)', rule: '#e8a860', rulerText: '#5a3410', rulerDim: '#c09a70', keyW: '#ffffff', keyB: '#4a3422', keyBTip: '#6e5038',
    keyHeld: '#ffa640', keyLine: '#e8d2b8', keyText: '#7a5a30', stepMark: '#ff6a00', dim: '#a07a50',
    plRowA: '#fffaf2', plRowB: '#fbefe0', plRowLine: '#f1dcc0', plBar: '#d9a46a', plBarDim: '#f3e2cc',
    headBg: 'rgba(255,255,255,0.0)', headLine: '#f1dcc0', headText: '#7a5a30', accent: '#ff7a00', songStart: '#ff7a00', curClip: '#3b2405', clipAlpha: 0.35,
    scopeBg: '#fff7ea', scopeFg: '#ff7a00', waveBg: '#fffaf2', waveMid: '#f1dcc0', colors: AERO_COLORS,
    scaleOut: 'rgba(110,60,10,0.13)', scaleRoot: 'rgba(255,122,0,0.14)', scaleIn: false,
    sbTrack: '#fffaf2', sbA: '#ffe2bd', sbB: '#ffb15a', sbBorder: '#d08a3c', sbBorderW: 1, sbHover: null, sbRadius: 6,
  },
  'aero-blue': {
    font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
    bg: '#f6fbff', rowW: '#f6fbff', rowB: '#e6f1fb', rowLine: '#d6e6f4', rowLineC: '#9cc0e0', outside: 'rgba(0,40,100,0.07)',
    barLine: '#5a9fd8', beatLine: '#bcd6ee', stepLine: '#e3eef8', patEnd: '#0a86e0', ghost: 'rgba(20,80,160,0.14)',
    selFill: '#ffffff', selStroke: '#0a6fd0', noteShade: '#000', noteText: '#0d2a4a', play: '#ff7a00',
    rulerBg: 'rgba(0,0,0,0)', rule: '#7ab8ea', rulerText: '#0d2a4a', rulerDim: '#8aaccc', keyW: '#ffffff', keyB: '#1e3550', keyBTip: '#3a5878',
    keyHeld: '#6ac4ff', keyLine: '#d0e0f0', keyText: '#4a6f94', stepMark: '#0a86e0', dim: '#5a7fa4',
    plRowA: '#f6fbff', plRowB: '#e9f3fc', plRowLine: '#d6e6f4', plBar: '#8ab8e0', plBarDim: '#dceaf6',
    headBg: 'rgba(0,0,0,0)', headLine: '#d6e6f4', headText: '#4a6f94', accent: '#0a78d8', songStart: '#ff7a00', curClip: '#0d2a4a', clipAlpha: 0.35,
    scopeBg: '#f2f9ff', scopeFg: '#0a86e0', waveBg: '#f6fbff', waveMid: '#d6e6f4', colors: AERO_COLORS,
    scaleOut: 'rgba(10,40,90,0.10)', scaleRoot: 'rgba(10,120,216,0.14)', scaleIn: false,
    sbTrack: '#f6fbff', sbA: '#e0f2ff', sbB: '#7cc4ff', sbBorder: '#5a9fd8', sbBorderW: 1, sbHover: null, sbRadius: 6,
  },
  'aero-green': {
    font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
    bg: '#0d2615', rowW: '#10301a', rowB: '#0a2111', rowLine: '#173f22', rowLineC: '#2b6a3a', outside: 'rgba(0,0,0,0.35)',
    barLine: '#5fb070', beatLine: '#24552f', stepLine: '#15361d', patEnd: '#9cff8a', ghost: 'rgba(200,255,200,0.14)',
    selFill: '#ffffff', selStroke: '#d8ff5a', noteShade: '#000', noteText: '#08200c', play: '#e8ff6a',
    rulerBg: 'rgba(0,0,0,0)', rule: '#3d8a52', rulerText: '#d8f5dc', rulerDim: '#5f8f68', keyW: '#dff2e2', keyB: '#0a1e10', keyBTip: '#1f4a2a',
    keyHeld: '#8cf27a', keyLine: '#9cc0a2', keyText: '#1f4a2a', stepMark: '#8cf27a', dim: '#8fbf98',
    plRowA: '#10301a', plRowB: '#0c2614', plRowLine: '#173f22', plBar: '#3d7a4c', plBarDim: '#15361d',
    headBg: 'rgba(0,0,0,0)', headLine: '#173f22', headText: '#a8d8b0', accent: '#9cff8a', songStart: '#e8ff6a', curClip: '#ffffff', clipAlpha: 0.3,
    scopeBg: '#07190c', scopeFg: '#8cf27a', waveBg: '#0d2615', waveMid: '#1f4a2a', glossAlpha: 0.14,
    scaleOut: 'rgba(0,0,0,0.45)', scaleRoot: 'rgba(156,255,138,0.10)',
    sbTrack: '#0d2615', sbA: '#33804a', sbB: '#5aa86c', sbBorder: '#0e3a1c', sbBorderW: 1, sbHover: null, sbRadius: 6,
    colors: ['#ff5a4a', '#ffe14a', '#ffa040', '#5ae0ff', '#6aa0ff', '#e07aff', '#7dff8a', '#e8f5e8'],
  },
};
SKINS['aero-lime'] = {
  font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
  bg: '#f7fff2', rowW: '#f7fff2', rowB: '#e9f8e0', rowLine: '#d4ecc8', rowLineC: '#9fd08c', outside: 'rgba(20,80,10,0.07)',
  barLine: '#5cb048', beatLine: '#bfe2b0', stepLine: '#e2f2d8', patEnd: '#24a02e', ghost: 'rgba(30,110,20,0.14)',
  selFill: '#ffffff', selStroke: '#1d8a26', noteShade: '#000', noteText: '#10300f', play: '#ff7a00',
  rulerBg: 'rgba(0,0,0,0)', rule: '#88c874', rulerText: '#143d18', rulerDim: '#8ab27c', keyW: '#ffffff', keyB: '#1d3a18', keyBTip: '#3a6232',
  keyHeld: '#8ee070', keyLine: '#d2e8c8', keyText: '#4a7a40', stepMark: '#24a02e', dim: '#5f8a54',
  plRowA: '#f7fff2', plRowB: '#ecf8e4', plRowLine: '#d4ecc8', plBar: '#8ccc78', plBarDim: '#dcefd2',
  headBg: 'rgba(0,0,0,0)', headLine: '#d4ecc8', headText: '#4a7a40', accent: '#24a02e', songStart: '#ff7a00', curClip: '#10300f', clipAlpha: 0.35,
  scopeBg: '#f2fbec', scopeFg: '#24a02e', waveBg: '#f7fff2', waveMid: '#d4ecc8', colors: AERO_COLORS,
  scaleOut: 'rgba(20,70,10,0.10)', scaleRoot: 'rgba(36,160,46,0.14)', scaleIn: false,
  sbTrack: '#f7fff2', sbA: '#e6ffd8', sbB: '#8ede72', sbBorder: '#5cb048', sbBorderW: 1, sbHover: null, sbRadius: 6,
};
SKINS['aero-crimson'] = {
  font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
  bg: '#260710', rowW: '#2e0a14', rowB: '#22060e', rowLine: '#3e1220', rowLineC: '#6e2238', outside: 'rgba(0,0,0,0.35)',
  barLine: '#b0506a', beatLine: '#55182a', stepLine: '#36101c', patEnd: '#ff8fa3', ghost: 'rgba(255,200,210,0.14)',
  selFill: '#ffffff', selStroke: '#ffe46a', noteShade: '#000', noteText: '#200008', play: '#ffe46a',
  rulerBg: 'rgba(0,0,0,0)', rule: '#9a3048', rulerText: '#f8dce2', rulerDim: '#946070', keyW: '#f6e2e6', keyB: '#1e050c', keyBTip: '#4a1424',
  keyHeld: '#ff8fa3', keyLine: '#c8a0aa', keyText: '#4a1424', stepMark: '#ff8fa3', dim: '#c9939e',
  plRowA: '#2e0a14', plRowB: '#26070f', plRowLine: '#3e1220', plBar: '#7a2a3c', plBarDim: '#36101c',
  headBg: 'rgba(0,0,0,0)', headLine: '#3e1220', headText: '#e0a8b4', accent: '#ff8fa3', songStart: '#ffe46a', curClip: '#ffffff', clipAlpha: 0.3,
  scopeBg: '#1a040a', scopeFg: '#ff8fa3', waveBg: '#260710', waveMid: '#4a1424', glossAlpha: 0.14,
  scaleOut: 'rgba(0,0,0,0.45)', scaleRoot: 'rgba(255,143,163,0.10)',
  sbTrack: '#260710', sbA: '#7a1028', sbB: '#b8405a', sbBorder: '#45060f', sbBorderW: 1, sbHover: null, sbRadius: 6,
  colors: ['#ff7a5a', '#ffe14a', '#ffa040', '#5ae0ff', '#6aa0ff', '#e07aff', '#7dff8a', '#f5e8ea'],
};
SKINS['aero-purple'] = {
  font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif', gloss: true,
  bg: '#fbf8ff', rowW: '#fbf8ff', rowB: '#f1eafb', rowLine: '#e0d4f0', rowLineC: '#b8a0dc', outside: 'rgba(50,10,100,0.07)',
  barLine: '#9a74d4', beatLine: '#d8c8ee', stepLine: '#ebe2f6', patEnd: '#8a4ae0', ghost: 'rgba(90,40,160,0.14)',
  selFill: '#ffffff', selStroke: '#6a2cbc', noteShade: '#000', noteText: '#1e0c36', play: '#ff7a00',
  rulerBg: 'rgba(0,0,0,0)', rule: '#b49ad8', rulerText: '#2e1a48', rulerDim: '#9a8ab4', keyW: '#ffffff', keyB: '#2a1a40', keyBTip: '#4e3a6a',
  keyHeld: '#c4a0f6', keyLine: '#e0d4f0', keyText: '#6a5a84', stepMark: '#8a4ae0', dim: '#7a6a94',
  plRowA: '#fbf8ff', plRowB: '#f3ecfc', plRowLine: '#e0d4f0', plBar: '#b49ad8', plBarDim: '#e8def4',
  headBg: 'rgba(0,0,0,0)', headLine: '#e0d4f0', headText: '#6a5a84', accent: '#8a4ae0', songStart: '#ff7a00', curClip: '#1e0c36', clipAlpha: 0.35,
  scopeBg: '#f6f0ff', scopeFg: '#8a4ae0', waveBg: '#fbf8ff', waveMid: '#e0d4f0', colors: AERO_COLORS,
  scaleOut: 'rgba(50,10,100,0.10)', scaleRoot: 'rgba(138,74,224,0.14)', scaleIn: false,
  sbTrack: '#fbf8ff', sbA: '#f2e8ff', sbB: '#c4a0f6', sbBorder: '#a07cd8', sbBorderW: 1, sbHover: null, sbRadius: 6,
};
// Frutiger Aero shapes and gloss, but the pixel skin's black/white/yellow/orange colours.
SKINS['aero-pixel'] = { ...SKINS.default, font: '600 13px "Segoe UI", Tahoma, sans-serif', fontSm: '600 10px "Segoe UI", Tahoma, sans-serif',
  gloss: true, glossAlpha: 0.22, rulerBg: 'rgba(0,0,0,0)', headBg: 'rgba(0,0,0,0)', rule: '#555', clipAlpha: 0.26,
  sbTrack: '#000', sbA: '#3a3a3a', sbB: '#666', sbBorder: '#8a8a8a', sbBorderW: 1, sbHover: null, sbRadius: 6 };
export const T = { ...SKINS['aero-pixel'] };
export function setCanvasSkin(name) { Object.assign(T, SKINS[name] || SKINS.default); }
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
function gloss(g, x, y, w, h) {
  if (!T.gloss) return;
  g.fillStyle = `rgba(255,255,255,${T.glossAlpha ?? 0.45})`; g.fillRect(x, y, w, Math.max(1, Math.floor(h / 2)));
  g.strokeStyle = 'rgba(80,30,0,0.45)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
const lum = hex => { let h = hex.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); const n = parseInt(h, 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

class CanvasView {
  constructor(canvas, app) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.app = app;
    this.W = 100; this.H = 100;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.sbW = 12; this.sbH = 12; this.sbDrag = null; this.pan = null;
    canvas.addEventListener('pointerdown', e => {
      this.c.setPointerCapture(e.pointerId);
      const p = this.local(e);
      if (e.button === 1) { e.preventDefault(); this.pan = { x: p.x, y: p.y, sx: this.sx, sy: this.sy }; this.c.style.cursor = 'grabbing'; return; }
      if (e.button === 0 && this.sbDown(p)) { this.redraw(); return; }
      this.onDown(e, p); this.redraw();
    });
    canvas.addEventListener('pointermove', e => {
      const p = this.local(e);
      if (this.pan) { this.sx = this.pan.sx - (p.x - this.pan.x); this.sy = this.pan.sy - (p.y - this.pan.y); this.clampScroll(); this.redraw(); return; }
      if (this.sbDrag) { this.sbMove(p); return; }
      this.setHot(this.sbThumbAt(p));
      if (this.sbAt(p)) { this.c.style.cursor = 'default'; return; }
      this.onMove(e, p);
    });
    canvas.addEventListener('pointerup', e => {
      if (this.pan) { this.pan = null; this.c.style.cursor = ''; return; }
      if (this.sbDrag) { this.sbDrag = null; this.redraw(); return; }
      this.onUp(e, this.local(e)); this.redraw();
    });
    canvas.addEventListener('pointerleave', () => this.setHot(null));
    canvas.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    canvas.addEventListener('dblclick', e => { this.onDbl && this.onDbl(e, this.local(e)); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.onWheel(e, this.local(e)); this.redraw(); }, { passive: false });
    this.needs = true;
  }
  local(e) { const r = this.c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  resize() {
    const r = this.c.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.W = Math.max(50, Math.floor(r.width)); this.H = Math.max(50, Math.floor(r.height));
    this.c.width = Math.floor(this.W * dpr); this.c.height = Math.floor(this.H * dpr);
    this.c.style.width = this.W + 'px'; this.c.style.height = this.H + 'px';
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.g.imageSmoothingEnabled = false;
    this.clampScroll && this.clampScroll();
    this.redraw();
  }
  redraw() { this.needs = true; }
  // ---- scrollbars: subclasses provide hBar()/vBar() -> { x, y, w, h, pos, view, content } and setScroll(axis, pos)
  thumbOf(ax, b) {
    const len = ax === 'h' ? b.w : b.h;
    const tl = Math.min(len, Math.max(28, len * Math.min(1, b.view / Math.max(1, b.content))));
    const room = len - tl, span = Math.max(0, b.content - b.view);
    return { start: span > 0 ? (b.pos / span) * room : 0, len: tl, room, span };
  }
  sbAt(p) {
    for (const [ax, b] of [['h', this.hBar()], ['v', this.vBar()]]) {
      if (b && p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h) return { ax, b };
    }
    return null;
  }
  sbDown(p) {
    const hit = this.sbAt(p); if (!hit) return false;
    const { ax, b } = hit, t = this.thumbOf(ax, b), c = ax === 'h' ? p.x - b.x : p.y - b.y;
    let grab = c - t.start;
    if (grab < 0 || grab > t.len) { grab = t.len / 2; } // clicked the track: jump there
    this.sbDrag = { ax, grab };
    this.sbMove(p);
    return true;
  }
  sbMove(p) {
    const ax = this.sbDrag.ax, b = ax === 'h' ? this.hBar() : this.vBar(); if (!b) return;
    const t = this.thumbOf(ax, b), c = (ax === 'h' ? p.x - b.x : p.y - b.y) - this.sbDrag.grab;
    this.setScroll(ax, t.room > 0 ? (c / t.room) * t.span : 0);
    this.redraw();
  }
  drawBars() {
    const g = this.g;
    for (const [ax, b] of [['h', this.hBar()], ['v', this.vBar()]]) {
      if (!b) continue;
      g.fillStyle = T.sbTrack || '#000'; g.fillRect(b.x, b.y, b.w, b.h);
      const t = this.thumbOf(ax, b);
      if (t.span <= 0) continue; // everything fits: no thumb
      const [x, y, w, h] = ax === 'h' ? [b.x + t.start, b.y, t.len, b.h] : [b.x, b.y + t.start, b.w, t.len];
      const bw = T.sbBorderW ?? 1, hot = T.sbHover && (this.sbHot === ax || (this.sbDrag && this.sbDrag.ax === ax));
      // same colours as the CSS thumbs: left to right on vertical bars; on horizontal bars
      // top to bottom with the lighter colour on top and the darker one at the bottom
      const a = T.sbA || '#000', z = T.sbB || a;
      let gr;
      if (ax === 'v') { gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, a); gr.addColorStop(1, z); }
      else { const [lt, dk] = lum(a) >= lum(z) ? [a, z] : [z, a]; gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, lt); gr.addColorStop(1, dk); }
      const r = Math.min(T.sbRadius || 0, w / 2, h / 2);
      g.beginPath();
      if (r > 0 && g.roundRect) g.roundRect(x + bw / 2, y + bw / 2, w - bw, h - bw, r); else g.rect(x + bw / 2, y + bw / 2, w - bw, h - bw);
      g.fillStyle = gr; g.fill();
      g.lineWidth = bw; g.strokeStyle = hot ? T.sbHover : (T.sbBorder || '#fff'); g.stroke();
    }
    const hb = this.hBar(), vb = this.vBar();
    if (hb && vb) { g.fillStyle = T.sbTrack || '#000'; g.fillRect(vb.x, hb.y, vb.w, hb.h); }
  }
  // which scroll-bar thumb (if any) the mouse is over, for the pixel skin's hover outline
  sbThumbAt(p) {
    const hit = this.sbAt(p); if (!hit) return null;
    const t = this.thumbOf(hit.ax, hit.b), c = hit.ax === 'h' ? p.x - hit.b.x : p.y - hit.b.y;
    return t.span > 0 && c >= t.start && c <= t.start + t.len ? hit.ax : null;
  }
  setHot(ax) { if (this.sbHot !== ax) { this.sbHot = ax; if (T.sbHover) this.redraw(); } }
  frame(force) {
    if (!this.c.offsetParent) return;
    if (this.needs || force) { this.needs = false; this.draw(); }
  }
}

// ====================== PIANO ROLL ======================
export class PianoRoll extends CanvasView {
  constructor(canvas, app) {
    super(canvas, app);
    this.zx = 22; this.rowH = 14; this.keyW = 58; this.rulerH = 24; this.velH = 64;
    this.sx = 0; this.sy = null;
    this.sel = new Set();
    this.snap = 1; this.lastLen = 2;
    this.slideMode = false; // SLIDE toggle: new notes are FL-style slide notes
    this.drag = null; this.clip = null; this.pasteOffset = 0;
  }
  get gridH() { return this.H - this.rulerH - this.velH - this.sbH; }
  contentSteps() {
    const pat = this.app.curPattern(); let end = pat ? patternLen(pat) : 16;
    for (const n of this.notes || []) end = Math.max(end, n.s + n.l);
    return Math.ceil(end / 16) * 16 + 16; // one spare bar to draw into
  }
  hBar() { const vw = this.W - this.sbW - this.keyW; return { x: this.keyW, y: this.H - this.sbH, w: vw, h: this.sbH, pos: this.sx, view: vw, content: Math.max(vw, this.contentSteps() * this.zx) }; }
  vBar() { return { x: this.W - this.sbW, y: this.rulerH, w: this.sbW, h: this.gridH, pos: this.sy, view: this.gridH, content: (MAXP - MINP + 1) * this.rowH }; }
  setScroll(ax, pos) { if (ax === 'h') this.sx = pos; else this.sy = pos; this.clampScroll(); }
  get notes() {
    const pat = this.app.curPattern(), ch = this.app.selChannel();
    if (!pat || !ch) return null;
    if (!pat.notes[ch.id]) pat.notes[ch.id] = [];
    return pat.notes[ch.id];
  }
  resetSelection() { this.sel.clear(); }
  xOf(step) { return this.keyW + step * this.zx - this.sx; }
  yOf(p) { return this.rulerH + (MAXP - p) * this.rowH - this.sy; }
  stepAt(x) { return (x - this.keyW + this.sx) / this.zx; }
  pitchAt(y) { return clamp(MAXP - Math.floor((y - this.rulerH + this.sy) / this.rowH), MINP, MAXP); }
  snapFloor(s) { return Math.max(0, Math.floor(s / this.snap + 1e-6) * this.snap); }
  snapRound(s) { return Math.round(s / this.snap) * this.snap; }
  clampScroll() {
    const totalH = (MAXP - MINP + 1) * this.rowH;
    if (this.sy == null) this.sy = (MAXP - 78) * this.rowH;
    this.sy = clamp(this.sy, 0, Math.max(0, totalH - this.gridH));
    this.sx = clamp(this.sx, 0, Math.max(0, this.contentSteps() * this.zx - (this.W - this.sbW - this.keyW)));
  }
  scrollToNotes() {
    const notes = this.notes;
    if (notes && notes.length) {
      const avg = notes.reduce((a, n) => a + n.p, 0) / notes.length;
      this.sy = (MAXP - avg) * this.rowH - this.gridH / 2;
    }
    this.clampScroll(); this.redraw();
  }
  hit(x, y) {
    const notes = this.notes; if (!notes) return null;
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      const x0 = this.xOf(n.s), x1 = this.xOf(n.s + n.l), y0 = this.yOf(n.p);
      if (x >= x0 && x <= x1 && y >= y0 && y < y0 + this.rowH) return n;
    }
    return null;
  }

  draw() {
    const g = this.g, W = this.W - this.sbW, H = this.H - this.sbH, app = this.app;
    this.clampScroll();
    g.fillStyle = T.bg; g.fillRect(0, 0, W, H);
    const pat = app.curPattern(), ch = app.selChannel();
    const notes = this.notes || [];
    const plen = pat ? patternLen(pat) : 16;
    const gy = this.rulerH, gh = this.gridH, gx = this.keyW;
    const pLo = this.pitchAt(gy + gh), pHi = this.pitchAt(gy);
    const scaleOn = app.project.scale && app.project.scale !== 'none';

    g.save(); g.beginPath(); g.rect(gx, gy, W - gx, gh); g.clip();
    for (let p = pLo; p <= pHi; p++) {
      const y = this.yOf(p);
      g.fillStyle = isBlack(p) ? T.rowB : T.rowW;
      g.fillRect(gx, y, W - gx, this.rowH);
      if (scaleOn) {
        if (!inScale(app.project, p)) { g.fillStyle = T.scaleOut || 'rgba(0,0,0,0.55)'; g.fillRect(gx, y, W - gx, this.rowH); }
        else {
          if (T.scaleIn !== false) { g.fillStyle = T.scaleIn || 'rgba(255,255,255,0.07)'; g.fillRect(gx, y, W - gx, this.rowH); }
          if (((p - (app.project.scaleKey || 0)) % 12 + 12) % 12 === 0) { g.fillStyle = T.scaleRoot || 'rgba(255,222,0,0.12)'; g.fillRect(gx, y, W - gx, this.rowH); }
        }
      }
      g.fillStyle = p % 12 === 0 ? T.rowLineC : T.rowLine;
      g.fillRect(gx, y + this.rowH - 1, W - gx, 1);
    }
    // outside pattern
    const xe = this.xOf(plen);
    if (xe < W) { g.fillStyle = T.outside; g.fillRect(Math.max(gx, xe), gy, W, gh); }
    const s0 = Math.floor(this.stepAt(gx)), s1 = Math.ceil(this.stepAt(W));
    for (let s = Math.max(0, s0); s <= s1; s++) {
      const x = Math.round(this.xOf(s));
      if (s % 16 === 0) g.fillStyle = T.barLine;
      else if (s % 4 === 0) g.fillStyle = T.beatLine;
      else if (this.zx >= 10) g.fillStyle = T.stepLine;
      else continue;
      g.fillRect(x, gy, s % 16 === 0 ? 2 : 1, gh);
    }
    if (xe >= gx && xe < W) { g.fillStyle = T.patEnd; g.fillRect(Math.round(xe) - 1, gy, 2, gh); }
    // ghost notes from other channels
    if (pat && app.showGhosts) {
      g.fillStyle = T.ghost;
      for (const cid of Object.keys(pat.notes)) {
        if (ch && cid === ch.id) continue;
        for (const n of pat.notes[cid]) {
          const y = this.yOf(n.p); if (y < gy - this.rowH || y > gy + gh) continue;
          g.fillRect(this.xOf(n.s) + 1, y + 2, n.l * this.zx - 2, this.rowH - 4);
        }
      }
    }
    // notes
    const col = ch ? T.colors[ch.color % 8] : T.selFill;
    g.font = T.font; g.textBaseline = 'middle';
    const labels = [];
    for (const n of notes) {
      const x = this.xOf(n.s), y = this.yOf(n.p), w = Math.max(3, n.l * this.zx);
      if (x > W || x + w < gx || y < gy - this.rowH || y > gy + gh) continue;
      const selected = this.sel.has(n);
      if (n.sl) { this.drawSlideNote(g, n, x, y, w, col, selected); labels.push({ n, x, y, w, selected, slide: true }); continue; }
      g.fillStyle = selected ? T.selFill : col;
      g.fillRect(x + 1, y + 1, w - 1, this.rowH - 1);
      g.fillStyle = T.noteShade;
      g.globalAlpha = 0.35 * (1 - (n.v ?? 0.8));
      g.fillRect(x + 1, y + 1, w - 1, this.rowH - 1);
      g.globalAlpha = 1;
      if (selected) { g.strokeStyle = T.selStroke; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 1, this.rowH - 1); }
      gloss(g, x + 1, y + 1, w - 1, this.rowH - 1); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x + w - 3, y + 2, 2, this.rowH - 3);
      labels.push({ n, x, y, w, selected });
    }
    // Note names: inside the note when they fit (full name, else just the letter); notes too small for
    // even a letter get a small tag right after them so the name never disappears.
    g.font = T.fontSm; g.textBaseline = 'middle';
    labels.sort((a, b) => a.n.p - b.n.p || a.x - b.x);
    const rowEnd = new Map();
    labels.forEach((L, i) => {
      const full = noteName(L.n.p), letter = full.replace(/-?\d+$/, '');
      const wf = g.measureText(full).width, wl = g.measureText(letter).width;
      const ty = L.y + this.rowH / 2 + 1;
      // inside: start after any tag that spills onto this note
      const sx = Math.max(L.x + (L.slide ? this.rowH + 1 : 4), (rowEnd.get(L.n.p) ?? -1e9) + 2), inner = L.x + L.w - 3 - sx;
      if (inner >= wl) {
        const txt = inner >= wf ? full : letter;
        g.fillStyle = L.slide ? (L.selected ? T.selStroke : col) : T.noteText; g.fillText(txt, sx, ty);
        rowEnd.set(L.n.p, sx + g.measureText(txt).width);
        return;
      }
      const tx = L.x + L.w + 2;
      if ((rowEnd.get(L.n.p) ?? -1e9) > tx) return; // would cover the previous name in this row
      const next = labels[i + 1] && labels[i + 1].n.p === L.n.p ? labels[i + 1].x : Infinity;
      const txt = next - tx >= wf + 5 ? full : letter, tw = (txt === full ? wf : wl) + 4;
      g.globalAlpha = 0.85; g.fillStyle = T.bg; g.fillRect(tx, L.y + 2, tw, this.rowH - 3); g.globalAlpha = 1;
      g.fillStyle = L.selected ? T.selStroke : col; g.fillText(txt, tx + 2, ty);
      rowEnd.set(L.n.p, tx + tw + 1);
    });
    g.font = T.font;
    // playhead
    const pos = app.mode === 'pattern' ? app.transport.position() : -1;
    if (pos >= 0) { const x = this.xOf(pos); g.fillStyle = T.play; g.fillRect(x, gy, 2, gh); }
    // box select
    if (this.drag && this.drag.type === 'box') {
      const d = this.drag; g.strokeStyle = T.selStroke; g.lineWidth = 1; g.setLineDash([4, 3]);
      g.strokeRect(Math.min(d.x0, d.x1) + 0.5, Math.min(d.y0, d.y1) + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      g.setLineDash([]);
    }
    g.restore();

    // ruler
    g.fillStyle = T.rulerBg; g.fillRect(0, 0, W, gy);
    g.fillStyle = T.rule; g.fillRect(0, gy - 2, W, 2);
    g.save(); g.beginPath(); g.rect(gx, 0, W - gx, gy); g.clip();
    g.font = T.font; g.textBaseline = 'middle';
    for (let s = Math.max(0, Math.floor(s0 / 4) * 4); s <= s1; s += 4) {
      const x = Math.round(this.xOf(s));
      if (s % 16 === 0) { g.fillStyle = s < plen ? T.rulerText : T.rulerDim; g.fillRect(x, 4, 2, gy - 6); g.fillText(String(s / 16 + 1), x + 5, gy / 2); }
      else { g.fillStyle = T.rulerDim; g.fillRect(x, gy - 8, 1, 6); }
    }
    if (pos >= 0) { const x = this.xOf(pos); g.fillStyle = T.play; g.font = T.font; g.fillText('▼', x - 5, gy / 2); }
    g.restore();

    // keyboard
    g.save(); g.beginPath(); g.rect(0, gy, gx, gh); g.clip();
    g.font = T.fontSm;
    for (let p = pLo; p <= pHi; p++) {
      const y = this.yOf(p);
      const held = app.heldKeys.has(p);
      if (isBlack(p)) { g.fillStyle = held ? T.keyHeld : T.keyB; g.fillRect(0, y, gx, this.rowH); g.fillStyle = T.keyBTip; g.fillRect(gx * 0.62, y, gx * 0.38, this.rowH); }
      else { g.fillStyle = held ? T.keyHeld : T.keyW; g.fillRect(0, y, gx, this.rowH); }
      if (app.project.scale && app.project.scale !== 'none' && !inScale(app.project, p) && !held) { g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, y, gx, this.rowH); }
      g.fillStyle = T.keyLine; g.fillRect(0, y + this.rowH - 1, gx, 1);
      if (p % 12 === 0) { g.fillStyle = T.keyText; g.fillText(noteName(p), 4, y + this.rowH / 2 + 1); }
      if (ch && p === ch.stepPitch) { g.fillStyle = T.stepMark; g.fillRect(gx - 6, y + 3, 4, this.rowH - 6); }
    }
    g.restore();
    g.fillStyle = T.rule; g.fillRect(gx - 2, gy, 2, gh);

    // velocity lane
    const vy = gy + gh;
    g.fillStyle = T.bg; g.fillRect(0, vy, W, this.velH);
    g.fillStyle = T.rule; g.fillRect(0, vy, W, 2);
    g.font = T.fontSm; g.fillStyle = T.dim; g.fillText('VELOCITY', 4, vy + 12);
    g.save(); g.beginPath(); g.rect(gx, vy + 2, W - gx, this.velH - 2); g.clip();
    for (const n of notes) {
      const x = this.xOf(n.s); if (x < gx - 10 || x > W) continue;
      const h = (this.velH - 10) * (n.v ?? 0.8);
      g.fillStyle = this.sel.has(n) ? T.selStroke : col;
      g.fillRect(x + 1, vy + this.velH - h - 2, 4, h);
      g.fillRect(x + 1, vy + this.velH - h - 2, Math.min(n.l * this.zx - 2, 12), 2);
    }
    g.restore();

    // corner label
    g.fillStyle = T.bg; g.fillRect(0, 0, gx - 2, gy - 2);
    g.font = T.fontSm; g.fillStyle = col;
    g.fillText(ch ? ch.name.slice(0, 7).toUpperCase() : '-', 4, gy / 2);
    if (!ch) { g.font = T.font; g.fillStyle = T.dim; g.fillText('ADD A CHANNEL TO BEGIN.', gx + 20, gy + 40); }
    this.drawBars();
  }

  // Slide notes: see-through body with a dashed outline and a solid slide triangle at the start.
  drawSlideNote(g, n, x, y, w, col, selected) {
    const h = this.rowH - 1, x1 = x + 1, y1 = y + 1, w1 = w - 1;
    g.globalAlpha = 0.38; g.fillStyle = selected ? T.selFill : col; g.fillRect(x1, y1, w1, h); g.globalAlpha = 1;
    const tw = Math.min(w1, h);
    g.fillStyle = selected ? T.selFill : col;
    g.beginPath(); g.moveTo(x1, y1 + h); g.lineTo(x1 + tw, y1 + h); g.lineTo(x1 + tw, y1); g.closePath(); g.fill();
    g.strokeStyle = selected ? T.selStroke : col; g.lineWidth = selected ? 2 : 1;
    g.setLineDash([3, 2]); g.strokeRect(x1 + 0.5, y1 + 0.5, w1 - 1, h - 1); g.setLineDash([]);
  }
  // Alt+click: switch a note (or the whole selection it belongs to) between slide and normal
  toggleSlide(hit) {
    const app = this.app;
    const targets = this.sel.has(hit) && this.sel.size > 1 ? [...this.sel] : [hit];
    const on = !hit.sl;
    app.snapshot();
    for (const n of targets) { if (on) n.sl = true; else delete n.sl; }
    if (!this.sel.has(hit)) { this.sel.clear(); this.sel.add(hit); }
    app.changed('notes');
    app.status(`${targets.length} note${targets.length > 1 ? 's' : ''} set to ${on ? 'SLIDE (bends the notes it overlaps; silent on its own)' : 'normal'}.`);
  }

  onDown(e, { x, y }) {
    const app = this.app;
    const gy = this.rulerH, gh = this.gridH;
    if (y < gy) return;
    if (x < this.keyW && y < gy + gh) {
      this.keyLive = app.liveStart(this.pitchAt(y));
      this.drag = { type: 'key' };
      return;
    }
    const notes = this.notes; if (!notes) return;
    if (y >= gy + gh) { this.drag = { type: 'vel', snapped: false }; this.setVel(x, y); return; }
    const step = this.stepAt(x), pitch = this.pitchAt(y), hit = this.hit(x, y);
    if (e.button === 2) {
      this.drag = { type: 'erase', snapped: false };
      this.eraseAt(x, y);
      return;
    }
    if (e.ctrlKey || e.metaKey) { this.drag = { type: 'box', x0: x, y0: y, x1: x, y1: y, add: e.shiftKey }; return; }
    if (hit && e.altKey) { e.preventDefault(); this.toggleSlide(hit); return; }
    if (hit) {
      const right = x > this.xOf(hit.s + hit.l) - 6;
      if (!this.sel.has(hit)) { if (!e.shiftKey) this.sel.clear(); this.sel.add(hit); }
      this.lastLen = hit.l;
      this.drag = { type: right ? 'resize' : 'move', hit, step0: step, p0: pitch, lastP: hit.p,
        orig: [...this.sel].map(n => ({ n, s: n.s, l: n.l, p: n.p })), snapped: false };
      if (!right) app.preview(hit.p, hit.v);
    } else {
      app.snapshot();
      const n = { s: this.snapFloor(step), l: this.lastLen, p: pitch, v: 0.8 };
      if (this.slideMode) n.sl = true;
      notes.push(n);
      if (!e.shiftKey) this.sel.clear();
      this.sel.add(n);
      this.drag = { type: 'move', hit: n, step0: step, p0: pitch, lastP: n.p, orig: [{ n, s: n.s, l: n.l, p: n.p }], snapped: true, created: true };
      app.preview(pitch);
      app.changed('notes');
    }
  }
  onMove(e, { x, y }) {
    const d = this.drag;
    if (!d) {
      const hit = (y > this.rulerH && y < this.rulerH + this.gridH && x > this.keyW) ? this.hit(x, y) : null;
      this.c.style.cursor = hit ? (x > this.xOf(hit.s + hit.l) - 6 ? 'ew-resize' : 'move') : (x < this.keyW ? 'pointer' : 'crosshair');
      return;
    }
    const step = this.stepAt(x), pitch = this.pitchAt(y);
    if (d.type === 'move') {
      const ds = this.snapRound(step - d.step0), dp = pitch - d.p0;
      if ((ds || dp) && !d.snapped) { this.app.snapshot(); d.snapped = true; }
      if (!d.snapped) return;
      const minS = Math.min(...d.orig.map(o => o.s));
      const ds2 = Math.max(ds, -minS);
      for (const o of d.orig) { o.n.s = o.s + ds2; o.n.p = clamp(o.p + dp, MINP, MAXP); }
      if (d.hit.p !== d.lastP) { d.lastP = d.hit.p; this.app.preview(d.hit.p, d.hit.v, 0.15); }
      this.app.changed('notes', true);
    } else if (d.type === 'resize') {
      const delta = step - d.step0;
      if (!d.snapped && Math.abs(delta) * this.zx > 2) { this.app.snapshot(); d.snapped = true; }
      if (!d.snapped) return;
      for (const o of d.orig) o.n.l = Math.max(this.snap, this.snapRound(o.l + delta));
      this.lastLen = d.hit.l;
      this.app.changed('notes', true);
    } else if (d.type === 'erase') this.eraseAt(x, y);
    else if (d.type === 'box') {
      d.x1 = x; d.y1 = y;
      const sA = this.stepAt(Math.min(d.x0, x)), sB = this.stepAt(Math.max(d.x0, x));
      const pA = this.pitchAt(Math.max(d.y0, y)), pB = this.pitchAt(Math.min(d.y0, y));
      if (!d.add) this.sel.clear();
      for (const n of this.notes || []) if (n.s < sB && n.s + n.l > sA && n.p >= pA && n.p <= pB) this.sel.add(n);
    } else if (d.type === 'vel') this.setVel(x, y);
    this.redraw();
  }
  onUp() {
    const d = this.drag; this.drag = null;
    if (!d) return;
    if (d.type === 'key' && this.keyLive) { this.app.liveStop(this.keyLive); this.keyLive = null; }
    if (d.snapped || d.created) { this.fitPattern(); this.app.changed('notes'); }
  }
  fitPattern() {
    const pat = this.app.curPattern(); if (!pat) return;
    let end = 0;
    for (const cid of Object.keys(pat.notes)) for (const n of pat.notes[cid]) end = Math.max(end, n.s + n.l);
    const need = Math.min(64, Math.ceil(end / 16 - 1e-6));
    if (need > pat.bars) { pat.bars = need; this.app.changed('pattern'); }
  }
  eraseAt(x, y) {
    const hit = this.hit(x, y);
    if (!hit) return;
    if (!this.drag.snapped) { this.app.snapshot(); this.drag.snapped = true; }
    const notes = this.notes; notes.splice(notes.indexOf(hit), 1);
    this.sel.delete(hit);
    this.app.changed('notes', true);
  }
  setVel(x, y) {
    const notes = this.notes; if (!notes) return;
    const st = this.stepAt(x);
    const v = clamp(1 - (y - (this.rulerH + this.gridH) - 6) / (this.velH - 10), 0.05, 1);
    let best = null, bd = 1e9;
    for (const n of notes) {
      if (this.sel.size && !this.sel.has(n)) continue;
      const dd = Math.abs(n.s - st + 0.3);
      if (st >= n.s - 0.5 && dd < bd) { bd = dd; best = n; }
    }
    if (!best || bd > Math.max(1, 12 / this.zx)) return;
    if (!this.drag.snapped) { this.app.snapshot(); this.drag.snapped = true; }
    const targets = this.sel.has(best) ? [...this.sel].filter(n => Math.abs(n.s - best.s) < 1e-6) : [best];
    for (const n of targets) n.v = Math.round(v * 100) / 100;
    this.app.changed('notes', true);
  }
  onWheel(e, { x }) {
    if (e.ctrlKey) {
      const st = this.stepAt(x);
      this.zx = clamp(this.zx * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 4, 80);
      this.sx = st * this.zx - (x - this.keyW);
    } else if (e.shiftKey) this.sx += e.deltaY;
    else { this.sy += e.deltaY * 0.6; this.sx += e.deltaX; }
    this.clampScroll();
  }
  onKey(e) {
    const notes = this.notes; if (!notes) return false;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (k === 'Delete' || k === 'Backspace') {
      if (!this.sel.size) return false;
      this.app.snapshot();
      for (const n of this.sel) { const i = notes.indexOf(n); if (i >= 0) notes.splice(i, 1); }
      this.sel.clear(); this.app.changed('notes'); return true;
    }
    if (ctrl && k.toLowerCase() === 'a') { this.sel = new Set(notes); this.redraw(); return true; }
    if (ctrl && k.toLowerCase() === 'c') {
      if (!this.sel.size) return false;
      const arr = [...this.sel]; const minS = Math.min(...arr.map(n => n.s)); const maxE = Math.max(...arr.map(n => n.s + n.l));
      this.clip = { notes: arr.map(n => ({ ...n, s: n.s - minS })), span: Math.ceil((maxE - minS) / 4) * 4 || 4, at: minS };
      this.pasteOffset = 0;
      this.app.status('Copied ' + arr.length + ' note(s).'); return true;
    }
    if (ctrl && k.toLowerCase() === 'v') {
      if (!this.clip) return false;
      this.app.snapshot();
      this.pasteOffset += this.clip.span;
      const base = this.clip.at + this.pasteOffset;
      this.sel.clear();
      for (const c of this.clip.notes) { const n = { ...c, s: base + c.s }; notes.push(n); this.sel.add(n); }
      this.fitPattern(); this.app.changed('notes'); return true;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && this.sel.size) {
      this.app.snapshot();
      for (const n of this.sel) {
        if (k === 'ArrowUp') n.p = clamp(n.p + (e.shiftKey ? 12 : 1), MINP, MAXP);
        if (k === 'ArrowDown') n.p = clamp(n.p - (e.shiftKey ? 12 : 1), MINP, MAXP);
        if (k === 'ArrowLeft') n.s = Math.max(0, n.s - this.snap);
        if (k === 'ArrowRight') n.s += this.snap;
      }
      const first = [...this.sel][0];
      if (k === 'ArrowUp' || k === 'ArrowDown') this.app.preview(first.p, first.v, 0.15);
      this.fitPattern(); this.app.changed('notes'); return true;
    }
    if (k === 'Escape') { this.sel.clear(); this.redraw(); return true; }
    return false;
  }
}

// ====================== PLAYLIST ======================
export class Playlist extends CanvasView {
  constructor(canvas, app) {
    super(canvas, app);
    this.bw = 40; this.th = 44; this.headW = 96; this.rulerH = 24;
    this.sx = 0; this.sy = 0; this.drag = null;
  }
  get pl() { return this.app.project.playlist; }
  xOf(bar) { return this.headW + bar * this.bw - this.sx; }
  barAt(x) { return (x - this.headW + this.sx) / this.bw; }
  trackAt(y) { return Math.floor((y - this.rulerH + this.sy) / this.th); }
  yOf(t) { return this.rulerH + t * this.th - this.sy; }
  contentBars() {
    let end = this.app.songStart + 1;
    for (const c of this.pl.clips) { const p = this.patById(c.pat); if (p) end = Math.max(end, c.bar + p.bars); }
    return end + 16; // room to keep arranging past the end
  }
  get viewW() { return this.W - this.sbW - this.headW; }
  get viewH() { return this.H - this.sbH - this.rulerH; }
  hBar() { return { x: this.headW, y: this.H - this.sbH, w: this.viewW, h: this.sbH, pos: this.sx, view: this.viewW, content: Math.max(this.viewW, this.contentBars() * this.bw) }; }
  vBar() { return { x: this.W - this.sbW, y: this.rulerH, w: this.sbW, h: this.viewH, pos: this.sy, view: this.viewH, content: Math.max(this.viewH, this.pl.tracks * this.th) }; }
  setScroll(ax, pos) { if (ax === 'h') this.sx = pos; else this.sy = pos; this.clampScroll(); }
  clampScroll() {
    this.sx = clamp(this.sx, 0, Math.max(0, this.contentBars() * this.bw - this.viewW));
    this.sy = clamp(this.sy, 0, Math.max(0, this.pl.tracks * this.th - this.viewH));
  }
  patById(id) { return this.app.project.patterns.find(p => p.id === id); }
  patColor(pat) { const i = this.app.project.patterns.indexOf(pat); return T.colors[(pat.color ?? i) % 8]; }
  clipAt(x, y) {
    const t = this.trackAt(y), b = this.barAt(x);
    for (let i = this.pl.clips.length - 1; i >= 0; i--) {
      const c = this.pl.clips[i]; const pat = this.patById(c.pat); if (!pat) continue;
      if (c.track === t && b >= c.bar && b < c.bar + pat.bars) return c;
    }
    return null;
  }
  draw() {
    const g = this.g, W = this.W - this.sbW, H = this.H - this.sbH, app = this.app;
    this.clampScroll();
    g.fillStyle = T.bg; g.fillRect(0, 0, W, H);
    const hx = this.headW, ry = this.rulerH;
    const b0 = Math.floor(this.barAt(hx)), b1 = Math.ceil(this.barAt(W));
    g.save(); g.beginPath(); g.rect(hx, ry, W - hx, H - ry); g.clip();
    for (let t = 0; t < this.pl.tracks; t++) {
      const y = this.yOf(t);
      g.fillStyle = t % 2 ? T.plRowB : T.plRowA; g.fillRect(hx, y, W, this.th);
      g.fillStyle = T.plRowLine; g.fillRect(hx, y + this.th - 1, W, 1);
    }
    for (let b = Math.max(0, b0); b <= b1; b++) {
      g.fillStyle = b % 4 === 0 ? T.plBar : T.plBarDim;
      g.fillRect(Math.round(this.xOf(b)), ry, 1, H);
    }
    g.font = T.font; g.textBaseline = 'top';
    for (const c of this.pl.clips) {
      const pat = this.patById(c.pat); if (!pat) continue;
      const x = this.xOf(c.bar), y = this.yOf(c.track), w = pat.bars * this.bw;
      if (x > W || x + w < hx) continue;
      const col = this.patColor(pat);
      const cur = pat.id === app.patId;
      g.fillStyle = col; g.globalAlpha = T.clipAlpha; g.fillRect(x + 1, y + 1, w - 2, this.th - 3); g.globalAlpha = 1;
      if (T.gloss) { g.fillStyle = `rgba(255,255,255,${(T.glossAlpha ?? 0.45) * 1.1})`; g.fillRect(x + 2, y + 2, w - 4, Math.floor((this.th - 5) / 2)); }
      g.strokeStyle = cur ? T.curClip : col; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, w - 4, this.th - 5);
      // mini preview
      let lo = 127, hi = 0; const all = [];
      for (const cid of Object.keys(pat.notes)) for (const n of pat.notes[cid]) { all.push(n); lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
      if (all.length) {
        const rng = Math.max(6, hi - lo), top = y + 17, hh = this.th - 23, sw = this.bw / 16;
        g.fillStyle = col;
        for (const n of all) {
          if (n.s >= pat.bars * 16) continue;
          g.fillRect(x + 3 + n.s * sw, top + (1 - (n.p - lo) / rng) * (hh - 2), Math.max(1, Math.min(n.l, pat.bars * 16 - n.s) * sw - 1), 2);
        }
      }
      g.save(); g.beginPath(); g.rect(x, y, w - 4, this.th); g.clip();
      g.fillStyle = cur ? T.curClip : col; g.font = T.fontSm; g.fillText(pat.name.toUpperCase(), x + 5, y + 6);
      g.restore(); g.font = T.font;
    }
    if (this.drag && this.drag.ghost) {
      const d = this.drag.ghost; g.strokeStyle = T.selStroke; g.setLineDash([4, 3]);
      g.strokeRect(this.xOf(d.bar) + 2, this.yOf(d.track) + 2, d.w * this.bw - 4, this.th - 5); g.setLineDash([]);
    }
    const pos = app.mode === 'song' ? app.transport.position() : -1;
    if (pos >= 0) { g.fillStyle = T.play; g.fillRect(this.xOf(pos / 16), ry, 2, H); }
    g.restore();
    // ruler
    g.fillStyle = T.rulerBg; g.fillRect(0, 0, W, ry);
    g.fillStyle = T.rule; g.fillRect(0, ry - 2, W, 2);
    g.save(); g.beginPath(); g.rect(hx, 0, W - hx, ry); g.clip();
    g.font = T.font; g.textBaseline = 'middle';
    for (let b = Math.max(0, b0); b <= b1; b++) {
      const x = Math.round(this.xOf(b));
      if (b % 4 === 0 || this.bw > 30) { g.fillStyle = b % 4 === 0 ? T.rulerText : T.rulerDim; g.fillRect(x, 6, 1, ry - 8); g.fillText(String(b + 1), x + 4, ry / 2); }
    }
    const sb = this.xOf(app.songStart);
    g.fillStyle = T.songStart; g.fillText('▼', sb - 5, ry / 2);
    if (pos >= 0) { g.fillStyle = T.play; g.fillText('▼', this.xOf(pos / 16) - 5, ry / 2); }
    g.restore();
    // headers
    g.save(); g.beginPath(); g.rect(0, ry, hx, H - ry); g.clip();
    g.font = T.fontSm; g.textBaseline = 'middle';
    for (let t = 0; t < this.pl.tracks; t++) {
      const y = this.yOf(t);
      g.fillStyle = T.headBg; g.fillRect(0, y, hx, this.th);
      g.fillStyle = T.headLine; g.fillRect(0, y + this.th - 1, hx, 1);
      g.fillStyle = T.headText; g.fillText('TRACK ' + (t + 1), 8, y + this.th / 2);
    }
    g.restore();
    g.fillStyle = T.rule; g.fillRect(hx - 2, ry, 2, H);
    g.fillStyle = T.bg; g.fillRect(0, 0, hx - 2, ry - 2);
    g.font = T.fontSm; g.fillStyle = T.accent; g.textBaseline = 'middle'; g.fillText('SONG', 8, ry / 2);
    if (!this.pl.clips.length) {
      g.font = T.font; g.fillStyle = T.dim; g.textBaseline = 'top';
      g.fillText('CLICK TO PLACE THE CURRENT PATTERN.', hx + 20, ry + 20);
      g.fillText('RIGHT-CLICK REMOVES. SWITCH TO SONG MODE TO HEAR IT.', hx + 20, ry + 44);
    }
    this.drawBars();
  }
  onDown(e, { x, y }) {
    const app = this.app;
    if (y < this.rulerH) {
      if (x > this.headW) { app.setSongStart(Math.max(0, Math.floor(this.barAt(x)))); }
      return;
    }
    if (x < this.headW) return;
    const t = this.trackAt(y); if (t < 0 || t >= this.pl.tracks) return;
    const hit = this.clipAt(x, y);
    if (e.button === 2) { this.drag = { type: 'erase', snapped: false }; this.eraseAt(x, y); return; }
    if (hit) {
      if (hit.pat !== app.patId) app.setPattern(hit.pat, true);
      this.drag = { type: 'move', clip: hit, b0: this.barAt(x), t0: t, bar: hit.bar, track: hit.track, snapped: false };
    } else {
      const pat = app.curPattern(); if (!pat) return;
      app.snapshot();
      const c = { pat: pat.id, bar: Math.max(0, Math.floor(this.barAt(x))), track: t };
      this.pl.clips.push(c);
      this.drag = { type: 'move', clip: c, b0: this.barAt(x), t0: t, bar: c.bar, track: t, snapped: true };
      app.changed('playlist');
    }
  }
  onMove(e, { x, y }) {
    const d = this.drag;
    if (!d) { this.c.style.cursor = (y > this.rulerH && x > this.headW && this.clipAt(x, y)) ? 'move' : (y < this.rulerH ? 'pointer' : 'crosshair'); return; }
    if (d.type === 'erase') { this.eraseAt(x, y); return; }
    if (d.type === 'move') {
      const db = Math.round(this.barAt(x) - d.b0), dt = this.trackAt(y) - d.t0;
      if ((db || dt) && !d.snapped) { this.app.snapshot(); d.snapped = true; }
      if (!d.snapped) return;
      d.clip.bar = Math.max(0, d.bar + db);
      d.clip.track = clamp(d.track + dt, 0, this.pl.tracks - 1);
      this.app.changed('playlist', true);
      this.redraw();
    }
  }
  onUp() {
    const d = this.drag; this.drag = null;
    if (d && d.snapped) this.app.changed('playlist');
  }
  onDbl(e, { x, y }) {
    const hit = y > this.rulerH && x > this.headW ? this.clipAt(x, y) : null;
    if (hit) { this.app.setPattern(hit.pat); this.app.showTab('piano'); }
  }
  eraseAt(x, y) {
    if (y < this.rulerH || x < this.headW) return;
    const hit = this.clipAt(x, y); if (!hit) return;
    if (!this.drag.snapped) { this.app.snapshot(); this.drag.snapped = true; }
    this.pl.clips.splice(this.pl.clips.indexOf(hit), 1);
    this.app.changed('playlist', true); this.redraw();
  }
  onWheel(e, { x }) {
    if (e.ctrlKey) {
      const b = this.barAt(x);
      this.bw = clamp(this.bw * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 8, 160);
      this.sx = b * this.bw - (x - this.headW);
    } else if (e.shiftKey) this.sy += e.deltaY;
    else this.sx += e.deltaY + e.deltaX;
    this.clampScroll();
  }
}
