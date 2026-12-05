// Tracker module import: ProTracker .mod, FastTracker 2 .xm, Impulse Tracker .it and FamiTracker .ftm.
//
// Each reader turns the module into the same row form ({orders, rows(order), ...}); play() then walks the
// song the way a tracker would (order list, jumps, breaks, speed/tempo, delays, cuts) and collects notes;
// toProject() makes the ChipTune project: one channel per instrument/sample, the song cut into bar-sized
// patterns (identical ones reused) laid out in the playlist, and the samples as WAV files.
import { blankProject, addChannel, addPattern } from './project.js';
import { samplerInst, DEFAULT_INST } from './presets.js';

export const MODULE_EXTS = ['mod', 'xm', 'it', 'ftm'];
export const isModuleFile = name => MODULE_EXTS.includes(String(name).split('.').pop().toLowerCase());

// ---------------------------------------------------------------- byte reader
class Reader {
  constructor(buf, pos = 0) { this.b = new Uint8Array(buf); this.v = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength); this.pos = pos; }
  get len() { return this.b.length; }
  need(n) { if (this.pos + n > this.b.length) throw new Error('the file is cut short or damaged'); }
  u8() { this.need(1); return this.b[this.pos++]; }
  s8() { this.need(1); return this.v.getInt8(this.pos++); }
  u16() { this.need(2); const x = this.v.getUint16(this.pos, true); this.pos += 2; return x; }
  u16be() { this.need(2); const x = this.v.getUint16(this.pos, false); this.pos += 2; return x; }
  u32() { this.need(4); const x = this.v.getUint32(this.pos, true); this.pos += 4; return x; }
  s32() { this.need(4); const x = this.v.getInt32(this.pos, true); this.pos += 4; return x; }
  bytes(n) { this.need(n); const x = this.b.subarray(this.pos, this.pos + n); this.pos += n; return x; }
  str(n) { return text(this.bytes(n)); }
  cstr() { let e = this.pos; while (e < this.len && this.b[e]) e++; const s = text(this.b.subarray(this.pos, e)); this.pos = Math.min(this.len, e + 1); return s; }
  at(p) { this.pos = p; return this; }
}
const text = u8 => { let s = ''; for (const c of u8) { if (!c) break; s += c >= 32 && c < 127 ? String.fromCharCode(c) : ' '; } return s.trim(); };

// ---------------------------------------------------------------- samples
// pcm: Float32Array (-1..1). rate: playback rate (Hz) at MIDI note 60. Returns a sampler voice description.
function makeSample(pcm, rate, { loopStart = 0, loopEnd = 0, loop = false, pingpong = false } = {}) {
  if (!pcm || pcm.length < 2 || !(rate > 0)) return null;
  let data = pcm, ls = 0;
  if (loop && loopEnd > loopStart + 1 && loopEnd <= pcm.length) {
    data = pcm.subarray(0, loopEnd);
    ls = loopStart;
    if (pingpong) { // unroll a ping-pong loop so a forward loop sounds the same
      const back = pcm.slice(loopStart + 1, loopEnd - 1).reverse();
      const d = new Float32Array(data.length + back.length); d.set(data); d.set(back, data.length); data = d;
    }
  } else loop = false;
  let peak = 0;
  for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > peak) peak = a; }
  if (peak < 1e-4) return null;
  // WAV rates must stay in a range browsers decode; move whole octaves into the root note instead
  let root = 60;
  while (rate < 4000) { rate *= 2; root += 12; }
  while (rate > 192000) { rate /= 2; root -= 12; }
  return { data, rate: Math.round(rate), root, loop, loopFrac: loop ? ls / data.length : 0, peak };
}

function wavBytes(f32, rate) {
  const n = f32.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767))), true);
  return b;
}

const pcm8 = (u8, signed = true) => { const f = new Float32Array(u8.length); for (let i = 0; i < u8.length; i++) f[i] = (signed ? (u8[i] << 24 >> 24) : u8[i] - 128) / 128; return f; };
const pcm16 = (u8, signed = true) => {
  const n = u8.length >> 1, f = new Float32Array(n), dv = new DataView(u8.buffer, u8.byteOffset, n * 2);
  for (let i = 0; i < n; i++) f[i] = (signed ? dv.getInt16(i * 2, true) : dv.getUint16(i * 2, true) - 32768) / 32768;
  return f;
};

// Volume envelope (points in ticks, values 0..64) -> ChipTune attack/decay/sustain/release + peak level.
function envADSR(points, { sustain = -1, loopStart = -1, loopEnd = -1, tick = 0.02, fade = 0.05 } = {}) {
  if (!points || points.length < 2) return { a: 0.002, d: 0.1, s: 1, r: Math.min(4, fade), peak: 1 };
  const upto = sustain >= 0 ? sustain : points.length - 1;
  let pk = 0, pkT = 0;
  for (let i = 0; i <= upto; i++) if (points[i].v > pk) { pk = points[i].v; pkT = points[i].t; }
  if (pk <= 0) return { a: 0.002, d: 0.05, s: 0, r: 0.02, peak: 0 };
  let s, dT;
  if (sustain >= 0) { s = points[sustain].v / pk; dT = points[sustain].t; }
  else if (loopStart >= 0 && loopEnd >= loopStart) { let sum = 0; for (let i = loopStart; i <= loopEnd; i++) sum += points[i].v; s = sum / (loopEnd - loopStart + 1) / pk; dT = points[loopStart].t; }
  else { s = points[points.length - 1].v / pk; dT = points[points.length - 1].t; }
  const tail = sustain >= 0 ? (points[points.length - 1].t - points[sustain].t) * tick : 0;
  return {
    a: Math.max(0.002, Math.min(4, pkT * tick)), d: Math.max(0.01, Math.min(8, (dT - pkT) * tick)), s: Math.max(0, Math.min(1, s)),
    r: Math.max(0.02, Math.min(4, tail + fade)), peak: pk / 64,
  };
}

// ---------------------------------------------------------------- ProTracker / Soundtracker .mod
const MOD_CHANNELS = { 'M.K.': 4, 'M!K!': 4, 'M&K!': 4, 'FLT4': 4, '4CHN': 4, 'N.T.': 4, '6CHN': 6, '8CHN': 8, 'FLT8': 8, 'CD81': 8, 'OKTA': 8, 'OCTA': 8 };
function readMOD(buf) {
  const r = new Reader(buf);
  if (r.len < 600) throw new Error('not a MOD file');
  const tag = text(r.b.subarray(1080, 1084)).padEnd(4);
  let chans = MOD_CHANNELS[tag] || 0, nSmp = 31;
  if (!chans && /^\d\dCH$/.test(tag)) chans = Math.max(1, +tag.slice(0, 2));
  if (!chans && /^\dCHN$/.test(tag)) chans = +tag[0];
  if (!chans && /^TDZ\d$/.test(tag)) chans = +tag[3];
  if (!chans) { chans = 4; nSmp = 15; } // old 15-sample Soundtracker module
  const title = r.str(20);
  const smp = [];
  for (let i = 0; i < nSmp; i++) {
    const name = r.str(22), len = r.u16be() * 2, ft = r.u8() & 15, vol = Math.min(64, r.u8()), ls = r.u16be() * 2, ll = r.u16be() * 2;
    smp.push({ name, len, finetune: ft > 7 ? ft - 16 : ft, vol, ls, ll });
  }
  const songLen = r.u8(); r.u8();
  const order = [...r.bytes(128)].slice(0, Math.max(1, Math.min(128, songLen)));
  if (nSmp === 31) r.pos += 4;
  let nPat = 0;
  for (const o of r.b.subarray(nSmp === 31 ? 952 : 472, (nSmp === 31 ? 952 : 472) + 128)) nPat = Math.max(nPat, o + 1);
  const patStart = r.pos, patBytes = 64 * chans * 4;
  if (patStart + nPat * patBytes > r.len) throw new Error('not a MOD file (patterns run past the end)');
  let sp = patStart + nPat * patBytes;
  for (const s of smp) {
    const n = Math.min(s.len, Math.max(0, r.len - sp));
    s.pcm = pcm8(r.b.subarray(sp, sp + n)); sp += s.len;
    const loop = s.ll > 2 && s.ls + s.ll <= s.len + 2;
    // C-2 (period 428) is MIDI 60; Amiga PAL clock; finetune in 1/8 semitones
    s.voice = makeSample(s.pcm, 7093789.2 / (2 * 428) * Math.pow(2, s.finetune / 96), { loop, loopStart: s.ls, loopEnd: Math.min(s.pcm.length, s.ls + s.ll) });
  }
  const pats = [];
  for (let p = 0; p < nPat; p++) {
    const rows = [];
    for (let row = 0; row < 64; row++) {
      const cells = [];
      for (let c = 0; c < chans; c++) {
        const o = patStart + p * patBytes + (row * chans + c) * 4, b = r.b;
        const ins = (b[o] & 0xf0) | (b[o + 2] >> 4), period = ((b[o] & 15) << 8) | b[o + 1], fx = b[o + 2] & 15, prm = b[o + 3];
        cells.push(modCell(period ? 48 + Math.round(12 * Math.log2(856 / period)) : null, ins || null, null, fx, prm, false));
      }
      rows.push(cells);
    }
    pats.push(rows);
  }
  return {
    format: 'MOD', title: title || 'MOD', channels: chans, speed: 6, tempo: 125, orders: order,
    rows: o => pats[order[o]], patName: o => 'Pattern ' + String(order[o]).padStart(2, '0'), porta: 24,
    voice(ins) {
      const s = smp[ins - 1]; if (!s || !s.voice) return null;
      return { key: 's' + ins, name: s.name || 'Sample ' + String(ins).padStart(2, '0'), sample: s.voice, wavName: `${String(ins).padStart(2, '0')} ${s.name}`, vol: s.vol / 64, env: null };
    },
  };
}

// one cell in the common row form. note: MIDI number, 'off' or 'cut'. fx: normalized effects
function modCell(note, ins, vol, fx, prm, xm) {
  const c = { note, ins, vol, fx: {} };
  switch (fx) {
    case 0x3: c.fx.porta = prm; break;
    case 0x5: c.fx.porta = 0; break; // tone porta continues
    case 0xB: c.fx.jump = prm; break;
    case 0xC: c.vol = Math.min(64, prm) / 64; break;
    case 0xD: c.fx.brk = (prm >> 4) * 10 + (prm & 15); break;
    case 0xE: {
      const x = prm >> 4, y = prm & 15;
      if (x === 0xC) c.fx.cut = y; else if (x === 0xD) c.fx.delay = y; else if (x === 0xE) c.fx.patDelay = y;
      break;
    }
    case 0xF: if (prm) { if (prm < 32) c.fx.speed = prm; else c.fx.tempo = prm; } break;
    case 20: if (xm) c.fx.keyoff = prm; break; // XM Kxx
  }
  return c;
}

// ---------------------------------------------------------------- FastTracker 2 .xm
function readXM(buf) {
  const r = new Reader(buf);
  if (r.str(17) !== 'Extended Module:') throw new Error('not an XM file');
  const title = r.str(20); r.u8(); r.str(20); r.u16();
  const hdrStart = r.pos, hdrSize = r.u32();
  const songLen = r.u16(); r.u16(); const chans = r.u16(), nPat = r.u16(), nIns = r.u16(); r.u16();
  if (!chans || chans > 128 || nPat > 256 || nIns > 256) throw new Error('the XM header is damaged');
  const speed = r.u16() || 6, tempo = r.u16() || 125;
  const order = [...r.bytes(256)].slice(0, Math.max(1, Math.min(256, songLen)));
  r.at(hdrStart + hdrSize);
  const pats = [];
  for (let p = 0; p < nPat; p++) {
    const st = r.pos, hl = r.u32(); r.u8(); const nRows = r.u16() || 64, size = r.u16();
    if (nRows > 1024 || hl > 1024) throw new Error('an XM pattern is damaged');
    r.at(st + hl);
    const end = r.pos + size, rows = [];
    for (let row = 0; row < nRows; row++) {
      const cells = [];
      for (let c = 0; c < chans; c++) {
        let note = 0, ins = 0, vol = 0, fx = 0, prm = 0;
        if (r.pos < end) {
          const b = r.u8();
          if (b & 0x80) { if (b & 1) note = r.u8(); if (b & 2) ins = r.u8(); if (b & 4) vol = r.u8(); if (b & 8) fx = r.u8(); if (b & 16) prm = r.u8(); }
          else { note = b; ins = r.u8(); vol = r.u8(); fx = r.u8(); prm = r.u8(); }
        }
        const cell = modCell(note === 97 ? 'off' : (note >= 1 && note <= 96 ? note + 11 : null), ins || null, null, fx, prm, true);
        if (vol >= 0x10 && vol <= 0x50) cell.vol = (vol - 0x10) / 64;
        else if (vol >= 0xF0) cell.fx.porta = (vol & 15) * 16;
        if (fx === 0xC) cell.vol = Math.min(64, prm) / 64;
        cells.push(cell);
      }
      rows.push(cells);
    }
    r.at(end);
    pats.push(rows);
  }
  const insts = [];
  for (let i = 0; i < nIns; i++) {
    const st = r.pos, size = r.u32(), name = r.str(22); r.u8(); const ns = r.u16();
    const ins = { name, samples: [], keymap: new Array(96).fill(0) };
    if (ns > 0) {
      r.u32();
      for (let k = 0; k < 96; k++) ins.keymap[k] = r.u8();
      const vpts = []; for (let k = 0; k < 12; k++) vpts.push({ t: r.u16(), v: r.u16() });
      r.pos += 48;
      const nv = r.u8(); r.u8(); const vs = r.u8(), vls = r.u8(), vle = r.u8(); r.pos += 3; const vt = r.u8(); r.u8(); r.pos += 4;
      const fadeout = r.u16();
      ins.env = vt & 1 ? { points: vpts.slice(0, Math.min(12, nv)), sustain: vt & 2 ? vs : -1, loopStart: vt & 4 ? vls : -1, loopEnd: vt & 4 ? vle : -1 } : null;
      ins.fadeout = fadeout;
    }
    r.at(st + size);
    const hdrs = [];
    for (let k = 0; k < ns; k++) {
      const len = r.u32(), ls = r.u32(), ll = r.u32(), vol = r.u8(), ft = r.s8(), type = r.u8(); r.u8(); const rel = r.s8(); r.u8(); const sname = r.str(22);
      hdrs.push({ len, ls, ll, vol, ft, type, rel, name: sname });
    }
    for (const h of hdrs) {
      const raw = r.bytes(Math.min(h.len, r.len - r.pos));
      const b16 = !!(h.type & 16);
      let pcm;
      if (b16) { // delta-coded 16-bit
        const n = raw.length >> 1, dv = new DataView(raw.buffer, raw.byteOffset, n * 2); pcm = new Float32Array(n); let acc = 0;
        for (let j = 0; j < n; j++) { acc = (acc + dv.getInt16(j * 2, true)) << 16 >> 16; pcm[j] = acc / 32768; }
      } else {
        pcm = new Float32Array(raw.length); let acc = 0;
        for (let j = 0; j < raw.length; j++) { acc = (acc + raw[j]) << 24 >> 24; pcm[j] = acc / 128; }
      }
      const div = b16 ? 2 : 1, lt = h.type & 3;
      h.voice = makeSample(pcm, 8363 * Math.pow(2, (h.rel + h.ft / 128) / 12), { loop: lt > 0, pingpong: lt === 2, loopStart: h.ls / div, loopEnd: (h.ls + h.ll) / div });
      ins.samples.push(h);
    }
    insts.push(ins);
  }
  return {
    format: 'XM', title: title || 'XM', channels: chans, speed, tempo, orders: order,
    rows: o => pats[order[o]] || null, patName: o => 'Pattern ' + String(order[o]).padStart(2, '0'), porta: 16,
    voice(insNo, note) {
      const ins = insts[insNo - 1]; if (!ins) return null;
      const k = note >= 12 && note < 108 ? ins.keymap[note - 12] : 0;
      const s = ins.samples[k]; if (!s || !s.voice) return null;
      const multi = ins.samples.filter(x => x.voice).length > 1;
      return {
        key: `i${insNo}s${k}`, name: (ins.name || s.name || 'Instrument ' + insNo) + (multi ? ` (${s.name || k + 1})` : ''),
        wavName: `${String(insNo).padStart(2, '0')}-${k + 1} ${s.name || ins.name}`, sample: s.voice, vol: s.vol / 64,
        env: ins.env ? { ...ins.env, fadeTicks: ins.fadeout ? 32768 / ins.fadeout : 0 } : { cutOnOff: true },
      };
    },
  };
}

// ---------------------------------------------------------------- Impulse Tracker .it
function itDecompress(r, count, is16, it215) {
  if (!(count > 0)) return new Float32Array(0);
  const out = is16 ? new Int16Array(count) : new Int8Array(count);
  const defW = is16 ? 17 : 9, lowerB = is16 ? -8 : -4, upperB = is16 ? 7 : 3, fetchA = is16 ? 4 : 3, blockLen = is16 ? 0x4000 : 0x8000;
  let pos = 0;
  while (pos < count) {
    const bytes = r.u16(), start = r.pos, data = r.bytes(Math.min(bytes, r.len - r.pos));
    let bit = 0;
    const read = n => { let v = 0; for (let i = 0; i < n; i++, bit++) { const byte = data[bit >> 3]; if (byte === undefined) throw new Error('IT sample data ends early'); v |= ((byte >> (bit & 7)) & 1) << i; } return v; };
    let width = defW, m1 = 0, m2 = 0, left = Math.min(blockLen, count - pos);
    const put = (v, top) => {
      if (v & top) v -= top << 1;
      m1 = is16 ? (m1 + v) << 16 >> 16 : (m1 + v) << 24 >> 24;
      m2 = is16 ? (m2 + m1) << 16 >> 16 : (m2 + m1) << 24 >> 24;
      out[pos++] = it215 ? m2 : m1; left--;
    };
    const change = w => { w++; if (w >= width) w++; width = w; };
    while (left > 0) {
      const v = read(width), top = 1 << (width - 1);
      if (width <= 6) { if (v === top) change(read(fetchA)); else put(v, top); }
      else if (width < defW) { if (v >= top + lowerB && v <= top + upperB) change(v - (top + lowerB)); else put(v, top); }
      else if (v & top) width = (v & ~top) + 1;
      else put(v & ~top, 0);
    }
    r.at(start + bytes);
  }
  const f = new Float32Array(count), k = is16 ? 32768 : 128;
  for (let i = 0; i < count; i++) f[i] = out[i] / k;
  return f;
}

function readIT(buf) {
  const r = new Reader(buf);
  if (r.str(4) !== 'IMPM') throw new Error('not an IT file');
  const title = r.str(26); r.u16();
  const nOrd = r.u16(), nIns = r.u16(), nSmp = r.u16(), nPat = r.u16(); r.u16(); const cmwt = r.u16(), flags = r.u16(); r.u16();
  if (nOrd > 256 || nIns > 256 || nSmp > 4000 || nPat > 256) throw new Error('the IT header is damaged');
  r.u8(); r.u8(); const speed = r.u8() || 6, tempo = r.u8() || 125;
  r.at(0xC0);
  const ordRaw = [...r.bytes(nOrd)];
  const insOff = [], smpOff = [], patOff = [];
  for (let i = 0; i < nIns; i++) insOff.push(r.u32());
  for (let i = 0; i < nSmp; i++) smpOff.push(r.u32());
  for (let i = 0; i < nPat; i++) patOff.push(r.u32());
  const order = [];
  for (const o of ordRaw) { if (o === 255) break; order.push(o); } // 254 (+++) entries are skipped while playing
  if (!order.some(o => o < nPat)) throw new Error('the IT song has no patterns in its order list');
  const useIns = !!(flags & 4);
  const smps = smpOff.map(off => {
    r.at(off);
    if (r.str(4) !== 'IMPS') return null;
    r.pos += 13; const gvl = r.u8(), flg = r.u8(), vol = r.u8(), name = r.str(26), cvt = r.u8(); r.u8();
    const len = r.u32(), lb = r.u32(), le = r.u32(), c5 = r.u32(), slb = r.u32(), sle = r.u32(), ptr = r.u32();
    const s = { name, vol: vol / 64, gvl: gvl / 64, voice: null };
    if (!(flg & 1) || !len) return s;
    try {
      const is16 = !!(flg & 2), stereo = !!(flg & 4);
      let pcm;
      r.at(ptr);
      // compressed data holds at least one bit per sample: never trust a length the file can't contain
      if (flg & 8) pcm = itDecompress(r, Math.min(len, (r.len - ptr) * 8, 1 << 24), is16, !!(cvt & 4));
      else {
        const raw = r.bytes(Math.min(len * (is16 ? 2 : 1), r.len - ptr));
        pcm = is16 ? pcm16(raw, !!(cvt & 1)) : pcm8(raw, !!(cvt & 1));
      }
      void stereo; // stereo samples: the left channel is used
      const loop = !!(flg & 16), sus = !!(flg & 32);
      const [a, b, pp] = loop ? [lb, le, !!(flg & 64)] : sus ? [slb, sle, !!(flg & 128)] : [0, 0, false];
      s.voice = makeSample(pcm, c5 || 8363, { loop: loop || sus, pingpong: pp, loopStart: a, loopEnd: b });
    } catch (e) { s.error = e.message; }
    return s;
  });
  const insts = useIns ? insOff.map(off => {
    r.at(off);
    if (r.str(4) !== 'IMPI') return null;
    const ins = { keymap: [], env: null };
    if (cmwt >= 0x200) {
      r.at(off + 0x14); ins.fadeout = r.u16(); r.at(off + 0x18); ins.gv = r.u8() / 128;
      r.at(off + 0x20); ins.name = r.str(26);
      r.at(off + 0x40); for (let k = 0; k < 120; k++) ins.keymap.push([r.u8(), r.u8()]);
      const fl = r.u8(), num = r.u8(), lpb = r.u8(), lpe = r.u8(), slb = r.u8(), sle = r.u8();
      const pts = []; for (let k = 0; k < 25; k++) { const v = r.u8(); const t = r.u16(); pts.push({ t, v }); }
      if (fl & 1) ins.env = { points: pts.slice(0, Math.max(0, Math.min(25, num))), sustain: fl & 4 ? slb : -1, loopStart: fl & 2 ? lpb : -1, loopEnd: fl & 2 ? lpe : -1 };
    } else { // old (pre-2.0) instrument
      r.at(off + 0x14); ins.fadeout = r.u16() * 2; ins.gv = 1;
      r.at(off + 0x20); ins.name = r.str(26);
      r.at(off + 0x40); for (let k = 0; k < 120; k++) ins.keymap.push([r.u8(), r.u8()]);
    }
    return ins;
  }) : [];
  const last = new Map(); // IT pattern packing remembers each channel's last mask and values
  const pats = patOff.map(off => {
    if (!off) return Array.from({ length: 64 }, () => []);
    r.at(off); const len = r.u16(), nRows = Math.min(1024, r.u16()); r.pos += 4;
    const end = Math.min(r.len, r.pos + len), rows = []; last.clear();
    for (let row = 0; row < nRows; row++) {
      const cells = [];
      while (r.pos < end) {
        const cv = r.u8(); if (!cv) break;
        const ch = (cv - 1) & 63, L = last.get(ch) || { mask: 0 };
        if (cv & 128) L.mask = r.u8();
        const m = L.mask, c = { note: null, ins: null, vol: null, fx: {} };
        let note = null, ins = null, vp = null, cmd = 0, prm = 0;
        if (m & 1) { note = L.note = r.u8(); }
        if (m & 2) { ins = L.ins = r.u8(); }
        if (m & 4) { vp = L.vp = r.u8(); }
        if (m & 8) { cmd = L.cmd = r.u8(); prm = L.prm = r.u8(); }
        if (m & 16) note = L.note; if (m & 32) ins = L.ins; if (m & 64) vp = L.vp; if (m & 128) { cmd = L.cmd; prm = L.prm; }
        last.set(ch, L);
        if (note != null) c.note = note < 120 ? note : (note === 254 ? 'cut' : 'off');
        if (ins) c.ins = ins;
        if (vp != null) { if (vp <= 64) c.vol = vp / 64; else if (vp >= 193 && vp <= 202) c.fx.porta = [0, 1, 4, 8, 16, 32, 64, 96, 128, 255][vp - 193]; }
        switch (cmd) {
          case 1: if (prm) c.fx.speed = prm; break;
          case 2: c.fx.jump = prm; break;
          case 3: c.fx.brk = prm; break;
          case 7: c.fx.porta = prm; break;
          case 12: c.fx.porta = 0; break;
          case 19: { const x = prm >> 4, y = prm & 15; if (x === 0xC) c.fx.cut = y || 1; else if (x === 0xD) c.fx.delay = y; else if (x === 0xE) c.fx.patDelay = y; break; }
          case 20: if (prm >= 0x20) c.fx.tempo = prm; break;
        }
        cells[ch] = c;
      }
      rows.push(cells);
    }
    return rows;
  });
  let chans = 1;
  for (const p of pats) for (const row of p) chans = Math.max(chans, row.length);
  return {
    format: 'IT', title: title || 'IT', channels: chans, speed, tempo, orders: order,
    rows: o => (order[o] < nPat ? pats[order[o]] : null), patName: o => 'Pattern ' + String(order[o]).padStart(2, '0'), porta: 16,
    voice(insNo, note) {
      let s, sNo, name, env = null, fade = 0, gv = 1, pitch = note;
      if (useIns) {
        const ins = insts[insNo - 1]; if (!ins || note < 0 || note >= 120) return null;
        const [mn, sn] = ins.keymap[note] || [note, 0];
        sNo = sn; pitch = mn; s = smps[sn - 1]; env = ins.env; fade = ins.fadeout; gv = ins.gv ?? 1;
        const multi = new Set(ins.keymap.map(k => k[1]).filter(Boolean)).size > 1;
        name = (ins.name || 'Instrument ' + insNo) + (multi && s ? ` (${s.name || 'sample ' + sn})` : '');
      } else { sNo = insNo; s = smps[insNo - 1]; name = s?.name; }
      if (!s || !s.voice) return null;
      return {
        key: useIns ? `i${insNo}s${sNo}` : 's' + sNo, name: name || s.name || 'Sample ' + sNo, pitch,
        wavName: `${String(sNo).padStart(2, '0')} ${s.name || name}`, sample: s.voice, vol: s.vol, gain: s.gvl * gv,
        env: env ? { ...env, fadeTicks: fade ? 1024 / fade : 0 } : null,
      };
    },
  };
}

// ---------------------------------------------------------------- FamiTracker .ftm
const MODE_LABEL = { pulse12: '12%', pulse25: '25%', square: '50%', metal: '(short noise)' };
const FT_DPCM_RATES = [4181.71, 4709.93, 5264.04, 5593.04, 6257.95, 7046.35, 7919.35, 8363.42, 9419.86, 11186.1, 12604.0, 13982.6, 16884.6, 21306.8, 24858.0, 33143.9];
const NES_NOISE_PERIODS = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];

function readFTM(buf, trackNo = 0) {
  const r = new Reader(buf);
  const head = text(r.b.subarray(0, 24));
  const hl = head.startsWith('FamiTracker Module') ? 18 : head.startsWith('Dn-FamiTracker Module') ? 21 : 0;
  if (!hl) throw new Error('not a FamiTracker module (.ftm)');
  r.at(hl);
  const fileVer = r.u32() & 0xffff;
  if (fileVer < 0x200) throw new Error('this FamiTracker module is too old (version ' + fileVer.toString(16) + '); open and re-save it in FamiTracker first');
  const blocks = new Map();
  while (r.pos + 16 <= r.len) {
    const id = text(r.b.subarray(r.pos, r.pos + 16));
    if (id === 'END') break;
    r.pos += 16;
    const ver = r.u32(), size = r.u32();
    if (size > r.len - r.pos) throw new Error('the FamiTracker module is damaged (block ' + id + ')');
    blocks.set(id, { ver, data: r.b.subarray(r.pos, r.pos + size) });
    r.pos += size;
  }
  const blk = id => { const b = blocks.get(id); return b ? { ver: b.ver, r: new Reader(b.data) } : null; };
  // PARAMS
  let chips = 0, nChan = 5, machine = 0, split = 21, n163 = 0;
  { const b = blk('PARAMS'); if (b) { const { ver, r: p } = b;
    if (ver === 1) p.s32(); else chips = p.u8();
    nChan = p.s32(); machine = p.s32();
    if (ver >= 7) { p.s32(); p.s32(); } else p.s32();
    if (ver > 2) p.s32();
    if (ver >= 9) p.s32();
    if (ver > 3 && ver <= 6) { p.s32(); p.s32(); }
    if (ver >= 5 && (chips & 16)) n163 = p.s32();
    if (ver >= 6) split = p.s32() || 32;
  } }
  // channel list, in FamiTracker's order
  const types = ['pulse', 'pulse', 'tri', 'noise', 'dpcm'], labels = ['Pulse 1', 'Pulse 2', 'Triangle', 'Noise', 'DPCM'];
  const add = (t, l) => { types.push(t); labels.push(l); };
  if (chips & 1) { add('vrc6pulse', 'VRC6 Pulse 1'); add('vrc6pulse', 'VRC6 Pulse 2'); add('saw', 'VRC6 Saw'); }
  if (chips & 8) { add('pulse', 'MMC5 Pulse 1'); add('pulse', 'MMC5 Pulse 2'); }
  if (chips & 16) for (let i = 0; i < Math.max(1, n163 || 1); i++) add('n163', 'N163 ' + (i + 1));
  if (chips & 4) add('fds', 'FDS');
  if (chips & 2) for (let i = 0; i < 6; i++) add('vrc7', 'VRC7 FM ' + (i + 1));
  if (chips & 32) for (let i = 0; i < 3; i++) add('s5b', '5B Square ' + (i + 1));
  if (!(nChan > 0) || nChan > 64) throw new Error('the FamiTracker module header is damaged');
  const chans = Math.min(nChan, types.length);
  // INFO
  let title = '';
  { const b = blk('INFO'); if (b) title = b.r.str(32); }
  // HEADER: tracks, titles, effect columns
  let tracks = 1; const trackNames = [], effCols = [];
  { const b = blk('HEADER'); if (b) { const { ver, r: h } = b;
    if (ver === 1) { for (let c = 0; c < nChan; c++) { h.u8(); effCols[c] = [h.u8() + 1]; } }
    else {
      tracks = h.u8() + 1;
      if (tracks > 64) throw new Error('the FamiTracker module header is damaged');
      if (ver >= 3) for (let t = 0; t < tracks; t++) trackNames.push(h.cstr());
      for (let c = 0; c < nChan; c++) { h.u8(); effCols[c] = []; for (let t = 0; t < tracks; t++) effCols[c][t] = h.u8() + 1; }
    }
  } }
  const track = Math.min(trackNo, tracks - 1);
  // INSTRUMENTS (2A03-style sequence instruments; DPCM key maps)
  const insts = new Map(), warnings = [];
  { const b = blk('INSTRUMENTS'); if (b) { const { ver, r: ir } = b;
    try {
      const count = Math.min(ir.s32(), 256);
      for (let i = 0; i < count; i++) {
        const idx = ir.s32(), type = ir.u8(), ins = { type, seq: [], dpcm: null };
        if (type === 1 || type === 2 || type === 6) { // 2A03, VRC6, S5B: sequence instruments
          const n = ir.s32(); void n;
          for (let k = 0; k < 5; k++) ins.seq.push({ on: ir.u8(), idx: ir.u8() });
          if (type === 1) {
            ins.dpcm = new Map();
            const one = note => { const smp = ir.u8(), pitch = ir.u8(); const delta = ver > 5 ? ir.s8() : -1; if (smp) ins.dpcm.set(note, { smp: smp - 1, rate: pitch & 15, loop: !!(pitch & 0x80), delta }); };
            if (ver >= 7) { const n2 = ir.s32(); for (let k = 0; k < n2; k++) one(ir.u8()); }
            else { const oct = ver === 1 ? 6 : 8; for (let k = 0; k < oct * 12; k++) one(k); }
          }
        } else if (type === 3) { ir.s32(); ir.bytes(8); } // VRC7: patch + custom registers
        else { warnings.push('some instruments use FDS or N163 settings ChipTune can\'t read; those channels get a simple wave instead'); break; }
        const nl = ir.s32(); ins.name = ir.str(Math.max(0, Math.min(nl, 256)));
        insts.set(idx, ins);
      }
    } catch (e) { warnings.push('some instrument settings could not be read'); }
  } }
  // SEQUENCES (2A03, VRC6, S5B): key chip:type:index
  const seqs = new Map();
  const readSeqs = (id, chip) => { const b = blk(id); if (!b) return; const { ver, r: sr } = b;
    try {
      const count = Math.min(sr.s32(), 4096), list = [];
      for (let i = 0; i < count; i++) {
        const idx = sr.s32(), type = ver === 1 ? 0 : sr.s32(), n = sr.u8();
        const loop = ver >= 3 ? sr.s32() : -1; let rel = -1, set = 0;
        if (ver === 4) { rel = sr.s32(); set = sr.s32(); }
        const vals = []; for (let k = 0; k < n; k++) { vals.push(sr.s8()); if (ver < 3) sr.u8(); }
        const s = { vals, loop, rel, set }; list.push(s); seqs.set(`${chip}:${type}:${idx}`, s);
      }
      if (ver === 5) { /* release points stored per index/type; ChipTune only needs them roughly */ }
      else if (ver >= 6) for (const s of list) { s.rel = sr.s32(); s.set = sr.s32(); }
    } catch (e) { /* keep what was read */ }
  };
  readSeqs('SEQUENCES', 1); readSeqs('SEQUENCES_VRC6', 2); readSeqs('SEQUENCES_S5B', 6);
  // FRAMES for the chosen track
  let frames = [], speed = 6, tempo = machine ? 125 : 150, patLen = 64;
  { const b = blk('FRAMES'); if (!b) throw new Error('the FamiTracker module has no song data'); const { ver, r: fr } = b;
    if (ver === 1) { const nf = fr.s32(), nc = fr.s32(); if (!(nf > 0 && nf <= 256 && nc > 0 && nc <= 64)) throw new Error('the FamiTracker song list is damaged'); for (let f = 0; f < nf; f++) frames.push([...fr.bytes(nc)]); }
    else for (let t = 0; t < tracks; t++) {
      const nf = fr.s32(); let sp = fr.s32(), tp = machine ? 125 : 150;
      if (ver >= 3) tp = fr.s32(); else if (sp >= split) { tp = sp; sp = 6; }
      const pl = fr.s32(), fl = [];
      if (!(pl > 0 && pl <= 256) || !(nf > 0 && nf <= 256)) throw new Error('the FamiTracker song list is damaged');
      for (let f = 0; f < nf; f++) fl.push([...fr.bytes(nChan)]);
      if (t === track) { frames = fl; speed = sp || 6; tempo = tp; patLen = pl; }
    }
  }
  // PATTERNS for the chosen track
  const pats = new Map(); // `${ch}:${pat}` -> Map(row -> cell)
  { const b = blk('PATTERNS'); if (b) { const { ver, r: pr } = b, compat200 = fileVer === 0x200;
    if (ver === 1) patLen = Math.max(1, Math.min(256, pr.s32()));
    try {
      while (pr.pos < pr.len) {
        const t = ver > 1 ? pr.s32() : 0, ch = pr.s32(), pi = pr.s32(), items = pr.s32();
        if (items < 0 || items > 256) throw new Error('bad pattern');
        const cells = new Map();
        const nfx = compat200 ? 1 : ver >= 6 ? 4 : (effCols[ch]?.[t] || 1);
        for (let k = 0; k < items; k++) {
          const row = compat200 || ver >= 6 ? pr.u8() : pr.s32();
          const note = pr.u8(), oct = pr.u8(), ins = pr.u8(), vol = pr.u8(), fx = [];
          for (let e = 0; e < nfx; e++) { const n = pr.u8(); if (n) fx.push([n, pr.u8()]); else if (ver < 6) pr.u8(); }
          cells.set(row, { note, oct, ins, vol, fx });
        }
        if (t === track) pats.set(`${ch}:${pi}`, cells);
      }
    } catch (e) { warnings.push('part of the pattern data could not be read'); }
  } }
  // DPCM samples
  const dsamples = [];
  { const b = blk('DPCM SAMPLES'); if (b) { const dr = b.r;
    try { const n = dr.u8(); for (let i = 0; i < n; i++) { const idx = dr.u8(), nl = dr.s32(); const name = dr.str(Math.max(0, Math.min(nl, 256))); const size = dr.s32(); dsamples[idx] = { name, bytes: dr.bytes(size) }; } }
    catch (e) { warnings.push('some DPCM samples could not be read'); }
  } }
  const dpcmPCM = (bytes, start) => { // 1-bit delta, LSB first
    const f = new Float32Array(bytes.length * 8); let lv = start >= 0 ? start : 64;
    for (let i = 0; i < bytes.length; i++) for (let k = 0; k < 8; k++) { lv = (bytes[i] >> k) & 1 ? Math.min(127, lv + 2) : Math.max(0, lv - 2); f[i * 8 + k] = (lv - 64) / 64; }
    return f;
  };
  if (tracks > 1 && trackNames.length) warnings.unshift(`imported song ${track + 1} of ${tracks}: "${trackNames[track] || 'untitled'}"`);

  const fxCell = fx => {
    const o = {};
    for (const [n, p] of fx) {
      if (n === 1) { if (p < split) { if (p) o.speed = p; } else o.tempo = p; }
      else if (n === 2) o.jump = p;
      else if (n === 3) o.brk = p;
      else if (n === 4) o.halt = true;
      else if (n === 6) o.porta = p;
      else if (n === 14) o.delay = p;
      else if (n === 23) o.cut = p;
      else if (n === 18) o.duty = p;
    }
    return o;
  };
  const rowsFor = f => {
    const fr = frames[f]; if (!fr) return null;
    const rows = [];
    for (let row = 0; row < patLen; row++) {
      const cells = [];
      for (let c = 0; c < chans; c++) {
        const it = pats.get(`${c}:${fr[c]}`)?.get(row);
        if (!it) { cells.push(null); continue; }
        const cell = { note: null, ins: it.ins < 64 ? it.ins + 1 : null, vol: it.vol < 16 ? it.vol / 15 : null, fx: fxCell(it.fx), ft: true };
        if (it.note >= 1 && it.note <= 12) { cell.note = (it.oct + 1) * 12 + it.note - 1; cell.raw = it.oct * 12 + it.note - 1; }
        else if (it.note === 13) cell.note = 'off'; else if (it.note === 14) cell.note = 'cut';
        cells.push(cell);
      }
      rows.push(cells);
    }
    return rows;
  };
  const seqOf = (ins, chip, type) => { const s = ins?.seq?.[type]; return s && s.on ? seqs.get(`${chip}:${type}:${s.idx}`) : null; };
  return {
    format: 'FTM', title: title || trackNames[track] || 'FamiTracker song', channels: chans, speed, tempo, ft: true, porta: 14, warnings,
    orders: frames.map((_, i) => i), rows: rowsFor, patName: f => 'Frame ' + f.toString(16).toUpperCase().padStart(2, '0'),
    tracks, trackNames,
    voice(insNo, note, ch, cell, st) {
      const t = types[ch], ins = insts.get(insNo - 1), iname = ins?.name || (insNo ? 'Instrument ' + String(insNo - 1).padStart(2, '0') : '');
      const chip = t === 'vrc6pulse' || t === 'saw' ? 2 : t === 's5b' ? 6 : 1;
      if (t === 'dpcm') {
        const a = ins?.dpcm?.get(cell.raw); if (!a) return null;
        const ds = dsamples[a.smp]; if (!ds || !ds.bytes.length) return null;
        const pcm = dpcmPCM(ds.bytes, a.delta);
        return { key: `dpcm:${a.smp}:${a.rate}:${a.loop ? 1 : 0}`, name: `DPCM · ${ds.name || 'sample ' + a.smp}`, pitch: 60,
          wavName: `DPCM ${a.smp} ${ds.name} r${a.rate}`, sample: makeSample(pcm, FT_DPCM_RATES[a.rate], { loop: a.loop, loopStart: 0, loopEnd: pcm.length }), vol: 1, gain: 0.9 };
      }
      const vs = seqOf(ins, chip, 0), ds = seqOf(ins, chip, 4), as = seqOf(ins, chip, 1);
      const duty = ds && ds.vals.length ? ds.vals[0] : (st.duty ?? 0);
      let wave, gain = 0.28, pitch = note, mode = '';
      if (t === 'pulse') { wave = ['pulse12', 'pulse25', 'square', 'pulse25'][duty & 3]; mode = wave; }
      else if (t === 'vrc6pulse') { wave = duty <= 1 ? 'pulse12' : duty <= 3 ? 'pulse25' : 'square'; mode = wave; }
      else if (t === 'tri') { wave = 'tri4'; gain = 0.5; }
      else if (t === 'saw') { wave = 'saw'; gain = 0.3; }
      else if (t === 'noise') {
        wave = duty & 1 ? 'metal' : 'noise'; gain = 0.3; mode = wave;
        const nv = (cell.raw ?? 0) & 15, clock = 1789773 / NES_NOISE_PERIODS[15 - nv];
        pitch = Math.max(0, Math.min(120, Math.round(60 + 12 * Math.log2(clock / 48000))));
      } else if (t === 'fds' || t === 'vrc7') { wave = 'sine'; gain = 0.3; }
      else if (t === 'n163') { wave = 'custom'; gain = 0.28; }
      else { wave = 'square'; gain = 0.25; } // Sunsoft 5B
      // volume sequence -> envelope (one value per frame, 0..15)
      const fps = machine ? 50 : 60;
      let env = { a: 0.002, d: 0.1, s: 1, r: 0.02, peak: 1 };
      if (vs && vs.vals.length) {
        const v = vs.vals.map(x => Math.max(0, Math.min(15, x)) / 15), end = vs.rel >= 0 ? vs.rel : v.length - 1;
        let pk = 0, pi = 0; for (let i = 0; i <= end; i++) if (v[i] > pk) { pk = v[i]; pi = i; }
        if (pk > 0) {
          let s, dT;
          if (vs.loop >= 0 && vs.loop <= end) { s = v.slice(vs.loop, end + 1).reduce((a, b) => a + b, 0) / (end - vs.loop + 1) / pk; dT = vs.loop; }
          else { s = v[end] / pk; dT = end; }
          env = { a: Math.max(0.002, pi / fps), d: Math.max(0.01, (dT - pi) / fps), s, r: vs.rel >= 0 ? Math.max(0.02, (v.length - vs.rel) / fps) : 0.02, peak: pk };
        } else env.peak = 0;
      }
      let arp = '';
      if (as && as.loop >= 0 && (as.set || 0) === 0) { const loopVals = as.vals.slice(as.loop); if (new Set(loopVals).size > 1) arp = loopVals.join(','); }
      return {
        key: `ft:${ch}:${insNo}:${mode}`, name: `${labels[ch]} · ${iname || 'no instrument'}${MODE_LABEL[mode] ? ' ' + MODE_LABEL[mode] : ''}`, pitch, synth: { wave, gain: gain * env.peak, a: env.a, d: env.d, s: env.s, r: env.r, arp, arpRate: fps }, vol: 1,
      };
    },
  };
}

// ---------------------------------------------------------------- play the song
// Walks the order list like the tracker would and returns notes in seconds.
function play(song) {
  const nCh = song.channels, notes = [];
  const chState = Array.from({ length: nCh }, () => ({ ins: null, vol: song.ft ? 1 : null, active: null, porta: 0, duty: 0, mode: '' }));
  let speed = song.speed, tempo = song.tempo, time = 0, order = 0, row = 0, rows = 0;
  const visited = new Set(), voices = new Map();
  const voiceOf = (ins, note, ch, c, st) => {
    const k = song.ft ? `${ins}:${note}:${ch}:${c.raw}:${st.duty}` : `${ins}:${note}`;
    if (!voices.has(k)) voices.set(k, song.voice(ins, note, ch, c, st));
    return voices.get(k);
  };
  const tickDur = () => (song.ft && !tempo ? 1 / 60 : 2.5 / Math.max(1, tempo));
  const first = { rowSec: Math.max(0.01, speed * tickDur()), set: false };
  const rowCounts = new Map(), starts = [];
  const end = (st, t) => { const a = st.active; if (!a) return; a.len = Math.max(0.005, t - a.start); notes.push(a); st.active = null; };
  outer:
  while (order < song.orders.length && rows < 100000 && time < 3600 && notes.length < 200000) {
    const pat = song.rows(order);
    if (!pat || !pat.length) { order++; continue; } // a skip marker: a pattern break's row still applies to the next one
    rowCounts.set(pat.length, (rowCounts.get(pat.length) || 0) + 1);
    starts.push({ order, time, row });
    while (row < pat.length) {
      const key = order + ':' + row;
      if (visited.has(key)) break outer; // the song loops back here: stop
      visited.add(key); rows++;
      const cells = pat[row] || [];
      let jump = null, brk = null, halt = false, pdelay = 0;
      for (const c of cells) if (c) {
        if (c.fx.speed) speed = c.fx.speed;
        if (c.fx.tempo) tempo = c.fx.tempo;
        if (c.fx.jump != null) jump = c.fx.jump;
        if (c.fx.brk != null) brk = c.fx.brk;
        if (c.fx.halt) halt = true;
        if (c.fx.patDelay) pdelay = Math.max(pdelay, c.fx.patDelay);
      }
      if (!first.set) { first.rowSec = Math.max(0.01, speed * tickDur()); first.set = true; }
      const tick = tickDur(), rowDur = speed * tick;
      for (let ch = 0; ch < Math.min(nCh, cells.length); ch++) {
        const c = cells[ch], st = chState[ch];
        if (!c) continue;
        if (c.fx.duty != null) st.duty = c.fx.duty;
        if (song.ft && c.fx.porta != null) st.ftPorta = c.fx.porta; // FamiTracker 3xx: on until 300, even on rows without a note
        const t0 = time + Math.min(speed - 1, c.fx.delay || 0) * tick;
        if (c.ins != null) { st.ins = c.ins; if (!song.ft) st.vol = null; }
        if (c.vol != null) st.vol = c.vol;
        if (typeof c.note === 'number') {
          // tone portamento: 3xx/5xx (MOD/XM), Gxx/Lxx (IT) on this row; FamiTracker's 3xx stays on until 300
          let porta = c.fx.porta;
          if (song.ft) porta = st.ftPorta > 0 ? st.ftPorta : null;
          if (porta != null && st.active) {
            if (porta) st.porta = porta;
            const target = voiceOf(st.ins, c.note, ch, c, st)?.pitch ?? c.note;
            const dist = Math.abs(target - st.active.cur), ticks = st.porta ? dist * song.porta / st.porta : speed;
            notes.push({ key: st.active.key, start: t0, len: Math.max(tick, Math.min(ticks, 64 * speed) * tick), pitch: target, vel: 1, sl: true });
            st.active.cur = target;
          } else {
            end(st, t0);
            const v = st.ins ? voiceOf(st.ins, c.note, ch, c, st) : null;
            if (v) {
              const vel = st.vol ?? v.vol ?? 1;
              if (vel > 0.01) st.active = { key: v.key, voice: v, start: t0, pitch: v.pitch ?? c.note, cur: v.pitch ?? c.note, vel };
            }
          }
        } else if (c.note === 'off' || c.note === 'cut') end(st, t0); // a key-off lets the note's release play
        else if (c.vol === 0 && st.active) end(st, t0);
        if (c.fx.cut != null && st.active) end(st, t0 + c.fx.cut * tick);
        if (c.fx.keyoff != null && st.active) end(st, t0 + c.fx.keyoff * tick);
      }
      time += rowDur * (1 + pdelay);
      if (halt) break outer;
      if (jump != null || brk != null) { // Bxx jumps to an order (frame), Dxx/Cxx breaks to a row of the next one
        order = jump != null ? jump : order + 1;
        row = brk ?? 0;
        if (order >= song.orders.length) break outer;
        continue outer;
      }
      row++;
    }
    order++; row = 0;
  }
  for (const st of chState) end(st, time);
  let common = 64, best = 0;
  for (const [n, k] of rowCounts) if (k > best) { best = k; common = n; }
  return { notes, length: time, rowSec: first.rowSec, commonRows: common, starts };
}

// ---------------------------------------------------------------- build the ChipTune project
export function readModule(fileName, buf, opts = {}) {
  const ext = String(fileName).split('.').pop().toLowerCase();
  const b = buf instanceof ArrayBuffer ? buf : buf.buffer;
  const song = ext === 'xm' ? readXM(b) : ext === 'it' ? readIT(b) : ext === 'ftm' ? readFTM(b, opts.track || 0) : readMOD(b);
  return song;
}

export function moduleToProject(song, baseName) {
  const played = play(song);
  if (!played.notes.length) throw new Error('no playable notes were found in this module');
  // tempo: one tracker row = one 16th-note step, unless that would be outside 50..300 BPM
  let stepsPerRow = 1, bpm = 15 / played.rowSec;
  while (bpm > 300) { bpm /= 2; stepsPerRow /= 2; }
  while (bpm < 50) { bpm *= 2; stepsPerRow *= 2; }
  const project = blankProject(song.title || baseName);
  project.bpm = Math.max(30, Math.min(300, Math.round(bpm)));
  project.reverbWet = 0.4;
  project.channels = []; project.patterns = [];
  const toStep = t => Math.round(t / played.rowSec * stepsPerRow * 1000) / 1000;
  // channels: one per instrument/sample (in order of first use)
  const chByKey = new Map(), samples = [];
  const tick = played.rowSec / Math.max(1, song.speed);
  for (const n of played.notes.filter(x => !x.sl).sort((a, b) => a.start - b.start)) {
    if (chByKey.has(n.key)) continue;
    const v = n.voice;
    const ch = addChannel(project, 'Square 50%', v.name.slice(0, 40));
    ch.color = chByKey.size % 8;
    ch.stepPitch = Math.round(n.pitch);
    ch.vol = 0.75;
    if (v.sample) {
      const env = v.env && v.env.points ? envADSR(v.env.points, { ...v.env, tick, fade: v.env.fadeTicks ? v.env.fadeTicks * tick : 0.05 }) : { a: 0.002, d: 0.1, s: 1, r: 0.03, peak: 1 };
      const file = cleanFile(`${baseName} ${v.wavName}`) + '.wav';
      ch.inst = samplerInst(file, v.sample.root, 0);
      // ChipTune normalises samples to a 0.9 peak when it loads them: undo that so levels match the module
      Object.assign(ch.inst, { a: env.a, d: env.d, s: env.s, r: env.r, reverb: 0, sLoop: v.sample.loop, sLoopStart: v.sample.loopFrac, sStart: 0, sEnd: 1,
        gain: Math.min(2, 0.5 * (v.sample.peak / 0.9) * (v.gain ?? 1) * env.peak) });
      samples.push({ file, ch, wav: wavBytes(v.sample.data, v.sample.rate) });
    } else if (v.synth) {
      ch.inst = { ...structuredClone(DEFAULT_INST), preset: '', ...v.synth, reverb: 0.05, filter: 'none' };
    }
    chByKey.set(n.key, ch);
  }
  // notes on the step grid
  const all = [];
  for (const n of played.notes) {
    const ch = chByKey.get(n.key); if (!ch) continue;
    const s = toStep(n.start), l = Math.max(0.05, toStep(n.start + n.len) - s);
    const note = { s, l: Math.round(l * 1000) / 1000, p: Math.max(0, Math.min(127, Math.round(n.pitch))), v: Math.round(Math.max(0.05, Math.min(1, n.vel)) * 100) / 100 };
    if (n.sl) note.sl = true;
    all.push({ ch: ch.id, note });
  }
  // cut the song into bar-aligned patterns, reusing identical ones
  const rowsPerPat = played.commonRows * stepsPerRow;
  let bars = rowsPerPat % 16 === 0 ? Math.max(1, Math.min(16, rowsPerPat / 16)) : 4;
  const span = bars * 16, total = Math.max(1, Math.ceil(toStep(played.length) / span));
  const chunks = Array.from({ length: total }, () => ({}));
  for (const { ch, note } of all) {
    const k = Math.min(total - 1, Math.floor(note.s / span + 1e-9));
    (chunks[k][ch] || (chunks[k][ch] = [])).push({ ...note, s: Math.round((note.s - k * span) * 1000) / 1000 });
  }
  const seen = new Map(), startAt = new Map();
  for (const st of played.starts) { const step = toStep(st.time); if (st.row === 0 && Math.abs(step / span - Math.round(step / span)) < 1e-6) startAt.set(Math.round(step / span), song.patName(st.order)); }
  let parts = 0;
  project.playlist.clips = [];
  for (let k = 0; k < total; k++) {
    const sig = JSON.stringify(Object.keys(chunks[k]).sort().map(c => [c, chunks[k][c].sort((a, b) => a.s - b.s || a.p - b.p)]));
    if (sig === '[]') continue;
    let pat = seen.get(sig);
    if (!pat) {
      pat = addPattern(project, startAt.get(k) || 'Part ' + (++parts), bars);
      pat.notes = chunks[k]; pat.ring = true;
      seen.set(sig, pat);
    }
    project.playlist.clips.push({ pat: pat.id, bar: k * bars, track: 0 });
  }
  if (!project.patterns.length) addPattern(project, 'Pattern 1', 1);
  return {
    project, samples,
    info: { format: song.format, title: song.title, notes: all.length, channels: project.channels.length, patterns: project.patterns.length, seconds: played.length, bars: total * bars, warnings: song.warnings || [] },
  };
}

const cleanFile = s => s.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'sample';

// FamiTracker modules can hold several songs: list them so the user can pick one
export function moduleSongs(fileName, buf) {
  if (!/\.ftm$/i.test(fileName)) return null;
  try { const s = readModule(fileName, buf, { track: 0 }); return s.tracks > 1 ? s.trackNames.length ? s.trackNames : Array.from({ length: s.tracks }, (_, i) => 'Song ' + (i + 1)) : null; }
  catch (e) { return null; }
}
