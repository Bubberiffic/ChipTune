// SoundFont 2 (.sf2) and DLS level 1/2 (.dls) support.
// Both formats are parsed into the same shape:
//   font = { name, type, presets: [{ name, bank, program, regions: [Region] }], samples: [...] }
//   Region = { keyLo, keyHi, velLo, velHi, sample, root, tune, scaleTuning, loop, loopStart, loopEnd,
//              gainDb, pan, env: { delay, attack, hold, decay, sustain, release }, filterHz, filterQ }
// Sample audio is converted to AudioBuffers lazily, only for regions that actually play.
import { api } from './api.js';

export const FONT_EXT = ['.sf2', '.dls'];
export function isSoundfontFile(name) { return FONT_EXT.some(e => String(name).toLowerCase().endsWith(e)); }

const fonts = new Map();   // file name -> font
const loading = new Map();

const tc2s = tc => Math.pow(2, tc / 1200);           // timecents -> seconds
const fourcc = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
function str(dv, o, n) {
  let s = '';
  for (let i = 0; i < n; i++) { const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); }
  return s.trim();
}
// Walks RIFF chunks between [start, end). Calls fn(id, dataOffset, size, listType|null)
function chunks(dv, start, end, fn) {
  let o = start;
  while (o + 8 <= end) {
    const id = fourcc(dv, o), size = dv.getUint32(o + 4, true);
    const data = o + 8;
    if (data + size > dv.byteLength + 1) break;
    if (id === 'LIST' || id === 'RIFF') fn(id, data + 4, size - 4, fourcc(dv, data));
    else fn(id, data, size, null);
    o = data + size + (size & 1);
  }
}

export function parseSoundfont(arrayBuffer, name) {
  const dv = new DataView(arrayBuffer);
  if (dv.byteLength < 12 || fourcc(dv, 0) !== 'RIFF') throw new Error('not a RIFF file');
  const form = fourcc(dv, 8);
  let font;
  if (form === 'sfbk') font = parseSF2(dv);
  else if (form === 'DLS ') font = parseDLS(dv);
  else throw new Error('not a SoundFont 2 or DLS file');
  font.name = name;
  font.buffers = new Map();
  font.presets.sort((a, b) => a.bank - b.bank || a.program - b.program || a.name.localeCompare(b.name));
  font.presets.forEach((p, i) => { p.index = i; });
  return font;
}

// ======================= SoundFont 2 =======================
const GEN = { startOff: 0, endOff: 1, loopStartOff: 2, loopEndOff: 3, startCoarse: 4, filterFc: 8, filterQ: 9, endCoarse: 12, pan: 17,
  delayVol: 33, attackVol: 34, holdVol: 35, decayVol: 36, sustainVol: 37, releaseVol: 38, instrument: 41, keyRange: 43, velRange: 44,
  loopStartCoarse: 45, keynum: 46, velocity: 47, atten: 48, loopEndCoarse: 50, coarse: 51, fine: 52, sampleID: 53, sampleModes: 54,
  scaleTuning: 56, rootKey: 58 };
const SF_DEFAULTS = { [GEN.filterFc]: 13500, [GEN.delayVol]: -12000, [GEN.attackVol]: -12000, [GEN.holdVol]: -12000,
  [GEN.decayVol]: -12000, [GEN.releaseVol]: -12000, [GEN.scaleTuning]: 100, [GEN.rootKey]: -1, [GEN.keynum]: -1, [GEN.velocity]: -1 };
// generators that preset zones may NOT add to (sample addressing, indices, modes)
const NOT_ADDITIVE = new Set([0, 1, 2, 3, 4, 12, 41, 43, 44, 45, 46, 47, 50, 53, 54, 57, 58]);

function parseSF2(dv) {
  let smpl = null, pdta = null;
  chunks(dv, 12, dv.byteLength, (id, off, size, type) => {
    if (id !== 'LIST') return;
    if (type === 'sdta') chunks(dv, off, off + size, (cid, co, cs) => { if (cid === 'smpl') smpl = { off: co, size: cs }; });
    if (type === 'pdta') {
      pdta = {};
      chunks(dv, off, off + size, (cid, co, cs) => { pdta[cid] = { off: co, size: cs }; });
    }
  });
  if (!smpl || !pdta || !pdta.phdr || !pdta.shdr) throw new Error('SoundFont is missing sample or preset data');
  const rec = (c, n) => Array.from({ length: Math.floor(c.size / n) }, (_, i) => c.off + i * n);
  const phdr = rec(pdta.phdr, 38).map(o => ({ name: str(dv, o, 20), program: dv.getUint16(o + 20, true), bank: dv.getUint16(o + 22, true), bag: dv.getUint16(o + 24, true) }));
  const bags = c => rec(c, 4).map(o => ({ gen: dv.getUint16(o, true) }));
  const gens = c => rec(c, 4).map(o => ({ op: dv.getUint16(o, true), lo: dv.getUint8(o + 2), hi: dv.getUint8(o + 3), amt: dv.getInt16(o + 2, true) }));
  const pbag = bags(pdta.pbag), pgen = gens(pdta.pgen), ibag = bags(pdta.ibag), igen = gens(pdta.igen);
  const inst = rec(pdta.inst, 22).map(o => ({ name: str(dv, o, 20), bag: dv.getUint16(o + 20, true) }));
  const samples = rec(pdta.shdr, 46).map(o => ({
    name: str(dv, o, 20), start: dv.getUint32(o + 20, true), end: dv.getUint32(o + 24, true),
    loopStart: dv.getUint32(o + 28, true), loopEnd: dv.getUint32(o + 32, true), rate: dv.getUint32(o + 36, true),
    pitch: dv.getUint8(o + 40), correction: dv.getInt8(o + 41), type: dv.getUint16(o + 44, true),
  }));
  const smplFrames = Math.floor(smpl.size / 2);

  // zones of a preset/instrument: [{ gens: Map, global }]
  const zonesOf = (bagStart, bagEnd, bagArr, genArr, terminalGen) => {
    const zs = [];
    for (let b = bagStart; b < bagEnd && b + 1 < bagArr.length; b++) {
      const g = new Map();
      for (let k = bagArr[b].gen; k < bagArr[b + 1].gen && k < genArr.length; k++) {
        const x = genArr[k];
        g.set(x.op, (x.op === GEN.keyRange || x.op === GEN.velRange) ? [x.lo, x.hi] : x.amt);
      }
      zs.push({ gens: g, global: !g.has(terminalGen) });
    }
    // only the first zone may be global
    return zs.filter((z, i) => !z.global || i === 0);
  };
  const range = (g, op) => g.get(op) || [0, 127];
  const instZones = inst.map((ins, i) => (i + 1 < inst.length ? zonesOf(ins.bag, inst[i + 1].bag, ibag, igen, GEN.sampleID) : []));

  const presets = [];
  for (let p = 0; p + 1 < phdr.length; p++) {
    const ph = phdr[p];
    const pz = zonesOf(ph.bag, phdr[p + 1].bag, pbag, pgen, GEN.instrument);
    const pGlobal = pz.length && pz[0].global ? pz[0].gens : new Map();
    const regions = [];
    for (const z of pz) {
      if (z.global) continue;
      const ii = z.gens.get(GEN.instrument);
      if (ii == null || ii < 0 || ii >= instZones.length) continue;
      const iz = instZones[ii];
      const iGlobal = iz.length && iz[0].global ? iz[0].gens : new Map();
      const pk = intersect(range(pGlobal, GEN.keyRange), range(z.gens, GEN.keyRange));
      const pv = intersect(range(pGlobal, GEN.velRange), range(z.gens, GEN.velRange));
      if (!pk || !pv) continue; // zone can never sound (its range lies outside the preset's)
      for (const zz of iz) {
        if (zz.global) continue;
        const k = intersect(pk, intersect(range(iGlobal, GEN.keyRange), range(zz.gens, GEN.keyRange)));
        const v = intersect(pv, intersect(range(iGlobal, GEN.velRange), range(zz.gens, GEN.velRange)));
        if (!k || !v) continue;
        // instrument level: defaults < global zone < local zone (override)
        const G = new Map(Object.entries(SF_DEFAULTS).map(([a, b]) => [+a, b]));
        for (const [op, val] of iGlobal) G.set(op, val);
        for (const [op, val] of zz.gens) G.set(op, val);
        // preset level: global < local, ADDED to the instrument values
        const P = new Map(pGlobal); for (const [op, val] of z.gens) P.set(op, val);
        for (const [op, val] of P) if (!NOT_ADDITIVE.has(op) && typeof val === 'number') G.set(op, (G.get(op) || 0) + val);
        const sid = G.get(GEN.sampleID);
        const sh = samples[sid];
        if (!sh || sh.type & 0x8000) continue; // ROM samples are not available
        const get = op => G.get(op) || 0;
        const start = clampI(sh.start + get(GEN.startOff) + get(GEN.startCoarse) * 32768, 0, smplFrames);
        const end = clampI(sh.end + get(GEN.endOff) + get(GEN.endCoarse) * 32768, start + 1, smplFrames);
        const ls = sh.loopStart + get(GEN.loopStartOff) + get(GEN.loopStartCoarse) * 32768;
        const le = sh.loopEnd + get(GEN.loopEndOff) + get(GEN.loopEndCoarse) * 32768;
        const modes = get(GEN.sampleModes) & 3;
        const root = G.get(GEN.rootKey) >= 0 ? G.get(GEN.rootKey) : (sh.pitch <= 127 ? sh.pitch : 60);
        regions.push({
          keyLo: k[0], keyHi: k[1], velLo: v[0], velHi: v[1],
          sample: `s${sid}:${start}:${end}`, src: { off: smpl.off, start, end, rate: sh.rate || 44100 },
          root, tune: get(GEN.coarse) * 100 + get(GEN.fine) + sh.correction, scaleTuning: G.get(GEN.scaleTuning),
          fixedKey: G.get(GEN.keynum),
          loop: (modes === 1 || modes === 3) && le > ls + 2, loopStart: ls - start, loopEnd: le - start,
          gainDb: -Math.max(0, get(GEN.atten)) * 0.04, // cB -> dB, with the usual 0.4 EMU scaling
          pan: clamp(get(GEN.pan) / 500, -1, 1),
          env: { delay: tc2s(G.get(GEN.delayVol)), attack: tc2s(G.get(GEN.attackVol)), hold: tc2s(G.get(GEN.holdVol)),
            decay: tc2s(G.get(GEN.decayVol)), sustain: Math.pow(10, -clamp(get(GEN.sustainVol), 0, 1440) / 200), release: tc2s(G.get(GEN.releaseVol)) },
          filterHz: 8.176 * Math.pow(2, G.get(GEN.filterFc) / 1200), filterQ: Math.pow(10, get(GEN.filterQ) / 200),
        });
      }
    }
    if (regions.length) presets.push({ name: ph.name || `Preset ${ph.program}`, bank: ph.bank, program: ph.program, regions });
  }
  return { type: 'SF2', presets, sampleCount: samples.length - 1, dv };
}
// Note on attenuation: SF2 stores it in centibels (cB); dB = cB / 10.

// ======================= DLS =======================
function parseDLS(dv) {
  const waves = [];       // { fmt, dataOff, dataSize, wsmp, listOff }
  const instruments = [];
  let ptbl = [], wvplData = 0;
  const parseWsmp = (o, size) => {
    if (size < 20) return null;
    const cb = dv.getUint32(o, true);
    const w = { unity: dv.getUint16(o + 4, true), fine: dv.getInt16(o + 6, true), gainDb: dv.getInt32(o + 8, true) / 655360, loops: [] };
    const n = dv.getUint32(o + 16, true);
    for (let i = 0, lo = o + cb; i < n && lo + 16 <= o + size; i++, lo += 16) {
      w.loops.push({ type: dv.getUint32(lo + 4, true), start: dv.getUint32(lo + 8, true), length: dv.getUint32(lo + 12, true) });
    }
    return w;
  };
  const parseArt = (o, size) => {
    const art = {};
    chunks(dv, o, o + size, (id, co) => {
      if (id !== 'art1' && id !== 'art2') return;
      const cb = dv.getUint32(co, true), n = dv.getUint32(co + 4, true);
      for (let i = 0, b = co + cb; i < n && b + 12 <= dv.byteLength; i++, b += 12) {
        const src = dv.getUint16(b, true), ctl = dv.getUint16(b + 2, true), dst = dv.getUint16(b + 4, true);
        const raw = dv.getInt32(b + 8, true);
        if (src !== 0 || ctl !== 0) continue; // only static (unmodulated) values
        art[dst] = raw;
      }
    });
    return art;
  };
  chunks(dv, 12, dv.byteLength, (id, off, size, type) => {
    if (id === 'ptbl') { const cb = dv.getUint32(off, true), n = dv.getUint32(off + 4, true); for (let i = 0; i < n; i++) ptbl.push(dv.getUint32(off + cb + i * 4, true)); }
    if (id !== 'LIST') return;
    if (type === 'wvpl') {
      wvplData = off;
      chunks(dv, off, off + size, (wid, wo, ws, wtype) => {
        if (wid !== 'LIST' || wtype !== 'wave') return;
        const w = { listOff: wo - 12 };
        chunks(dv, wo, wo + ws, (cid, co, cs) => {
          if (cid === 'fmt ') w.fmt = { tag: dv.getUint16(co, true), ch: dv.getUint16(co + 2, true), rate: dv.getUint32(co + 4, true), bits: dv.getUint16(co + 14, true) };
          if (cid === 'data') { w.dataOff = co; w.dataSize = cs; }
          if (cid === 'wsmp') w.wsmp = parseWsmp(co, cs);
        });
        waves.push(w);
      });
    }
    if (type === 'lins') {
      chunks(dv, off, off + size, (iid, io, is, itype) => {
        if (iid !== 'LIST' || itype !== 'ins ') return;
        const ins = { name: '', bank: 0, program: 0, drum: false, regions: [], art: {} };
        chunks(dv, io, io + is, (cid, co, cs, ctype) => {
          if (cid === 'insh') { const b = dv.getUint32(co + 4, true); ins.drum = !!(b & 0x80000000); ins.bank = ins.drum ? 128 : ((b >> 8) & 0x7f); ins.program = dv.getUint32(co + 8, true) & 0x7f; }
          if (cid === 'LIST' && ctype === 'INFO') chunks(dv, co, co + cs, (nid, no, ns) => { if (nid === 'INAM') ins.name = str(dv, no, ns); });
          if (cid === 'LIST' && (ctype === 'lart' || ctype === 'lar2')) ins.art = parseArt(co, cs);
          if (cid === 'LIST' && ctype === 'lrgn') {
            chunks(dv, co, co + cs, (rid, ro, rs, rtype) => {
              if (rid !== 'LIST' || (rtype !== 'rgn ' && rtype !== 'rgn2')) return;
              const rg = { art: null };
              chunks(dv, ro, ro + rs, (xid, xo, xs, xtype) => {
                if (xid === 'rgnh') { rg.keyLo = dv.getUint16(xo, true); rg.keyHi = dv.getUint16(xo + 2, true); rg.velLo = dv.getUint16(xo + 4, true); rg.velHi = dv.getUint16(xo + 6, true); }
                if (xid === 'wsmp') rg.wsmp = parseWsmp(xo, xs);
                if (xid === 'wlnk') rg.table = dv.getUint32(xo + 8, true);
                if (xid === 'LIST' && (xtype === 'lart' || xtype === 'lar2')) rg.art = parseArt(xo, xs);
              });
              ins.regions.push(rg);
            });
          }
        });
        instruments.push(ins);
      });
    }
  });
  // map pool-table offsets to waves (offsets are relative to the wave pool's data)
  const byOff = new Map();
  waves.forEach((w, i) => { byOff.set(w.listOff - wvplData, i); byOff.set(w.listOff - wvplData + 4, i); byOff.set(w.listOff - wvplData - 4, i); });
  const waveFor = t => { const off = ptbl[t]; if (off != null && byOff.has(off)) return byOff.get(off); return t < waves.length ? t : -1; };

  const T = v => (v === -2147483648 || v == null) ? 0 : tc2s(v / 65536);
  const presets = [];
  for (const ins of instruments) {
    const regions = [];
    for (const rg of ins.regions) {
      const wi = waveFor(rg.table ?? 0);
      const w = waves[wi];
      if (!w || !w.fmt || w.dataOff == null) continue;
      const ws = rg.wsmp || w.wsmp || { unity: 60, fine: 0, gainDb: 0, loops: [] };
      const art = { ...ins.art, ...(rg.art || {}) };
      const frames = Math.floor(w.dataSize / Math.max(1, (w.fmt.bits >> 3) * w.fmt.ch));
      const lp = ws.loops[0];
      const has = k => art[k] != null;
      regions.push({
        keyLo: rg.keyLo ?? 0, keyHi: rg.keyHi ?? 127, velLo: rg.velLo ?? 0, velHi: (rg.velHi || 127),
        sample: `w${wi}`, src: { wave: w, frames },
        root: ws.unity, tune: ws.fine + (has(0x0003) ? art[0x0003] / 65536 : 0), scaleTuning: 100, fixedKey: -1,
        loop: !!lp && lp.length > 2, loopStart: lp ? lp.start : 0, loopEnd: lp ? lp.start + lp.length : 0,
        gainDb: ws.gainDb + (has(0x0001) ? art[0x0001] / 655360 : 0),
        pan: has(0x0004) ? clamp(art[0x0004] / 65536 / 500, -1, 1) : 0,
        env: { delay: T(art[0x020B]), attack: T(art[0x0206]), hold: T(art[0x020C]), decay: T(art[0x0207]),
          sustain: has(0x020A) ? clamp(art[0x020A] / 65536 / 1000, 0, 1) : 1, release: T(art[0x0209]) },
        filterHz: has(0x0500) ? 440 * Math.pow(2, (art[0x0500] / 65536 - 6900) / 1200) : 20000, filterQ: has(0x0501) ? Math.pow(10, art[0x0501] / 65536 / 200) : 0.707,
      });
    }
    if (regions.length) presets.push({ name: ins.name || `Program ${ins.program}`, bank: ins.bank, program: ins.program, regions });
  }
  return { type: 'DLS', presets, sampleCount: waves.length, dv };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clampI = (v, a, b) => Math.min(b, Math.max(a, Math.round(v)));
function intersect(a, b) { if (!a || !b) return null; const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]); return lo <= hi ? [lo, hi] : null; }

// ======================= audio =======================
export function regionBuffer(font, rg) {
  let buf = font.buffers.get(rg.sample);
  if (buf) return buf;
  const dv = font.dv;
  if (rg.src.wave) {
    const w = rg.src.wave, f = w.fmt, n = rg.src.frames, bps = f.bits >> 3;
    const rate = clamp(f.rate || 22050, 3000, 384000);
    buf = new AudioBuffer({ length: Math.max(1, n), numberOfChannels: Math.min(2, Math.max(1, f.ch)), sampleRate: rate });
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const out = buf.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const o = w.dataOff + (i * f.ch + c) * bps;
        let v;
        if (f.tag === 3 && bps === 4) v = dv.getFloat32(o, true);
        else if (bps === 1) v = (dv.getUint8(o) - 128) / 128;
        else if (bps === 2) v = dv.getInt16(o, true) / 32768;
        else if (bps === 3) v = ((dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16))) / 8388608;
        else v = dv.getInt32(o, true) / 2147483648;
        out[i] = v;
      }
    }
  } else {
    const s = rg.src, n = s.end - s.start;
    buf = new AudioBuffer({ length: Math.max(1, n), numberOfChannels: 1, sampleRate: clamp(s.rate, 3000, 384000) });
    const out = buf.getChannelData(0);
    for (let i = 0; i < n; i++) out[i] = dv.getInt16(s.off + (s.start + i) * 2, true) / 32768;
  }
  font.buffers.set(rg.sample, buf);
  return buf;
}

export function findPreset(font, bank, program) {
  return font.presets.find(p => p.bank === bank && p.program === program) || null;
}
// Regions that should sound for a key + velocity (0..127).
export function regionsFor(inst, key, vel127) {
  const font = fonts.get(inst.sfFile);
  if (!font) return null;
  const p = findPreset(font, inst.sfBank | 0, inst.sfProgram | 0);
  if (!p) return null;
  const k = Math.round(key);
  return p.regions.filter(r => k >= r.keyLo && k <= r.keyHi && vel127 >= r.velLo && vel127 <= r.velHi).map(r => ({ ...r, font }));
}

export function getFont(name) { return fonts.get(name) || null; }
export function addFontBytes(name, arrayBuffer) {
  const font = parseSoundfont(arrayBuffer, name);
  font.size = arrayBuffer.byteLength;
  fonts.set(name, font);
  return font;
}
export async function loadFont(name) {
  if (!name) return null;
  if (fonts.has(name)) return fonts.get(name);
  if (loading.has(name)) return loading.get(name);
  const p = (async () => addFontBytes(name, await api.soundfontData(name)))();
  loading.set(name, p);
  try { return await p; } finally { loading.delete(name); }
}
export function projectFontNames(project) {
  const s = new Set();
  for (const ch of project.channels || []) { const i = ch.inst || {}; if ((i.wave === 'soundfont' || i.wave2 === 'soundfont') && i.sfFile) s.add(i.sfFile); }
  return [...s];
}
export function presetLabel(p) { return `${String(p.bank).padStart(3, '0')}:${String(p.program).padStart(3, '0')}  ${p.name}`; }
