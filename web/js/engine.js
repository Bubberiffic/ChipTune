// ChipTune audio engine: chip synth voices, per-channel effect strips, transport, offline render.
import { DEFAULT_INST } from './presets.js';
import { getSample, ensureProjectSamples } from './samples.js';
import { regionsFor, regionBuffer } from './soundfont.js';

export const midiToFreq = p => 440 * Math.pow(2, (p - 69) / 12);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NOISE = new Set(['noise', 'metal']);

export function parseArp(str) {
  if (!str) return [];
  return String(str).split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n)).slice(0, 16);
}

export class Engine {
  constructor(ctx) {
    this.ctx = ctx;
    this.strips = new Map();
    this.waveCache = new Map();
    this.voices = new Set();
    this.irDecay = -1;
  }

  async init() {
    const ctx = this.ctx;
    await ctx.audioWorklet.addModule(new URL('./crusher-worklet.js', import.meta.url));
    this.master = ctx.createGain();
    // Transparent safety limiter: untouched below 80% of full scale, soft-rounds peaks above it.
    // (The built-in DynamicsCompressor was squashing note envelopes even at low levels.)
    this.clipIn = ctx.createGain(); this.clipIn.gain.value = 0.5;
    this.comp = ctx.createWaveShaper();
    { const n = 4097, c = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2, ax = Math.abs(x);
        c[i] = Math.sign(x) * (ax < 0.8 ? ax : 0.8 + 0.2 * Math.tanh((ax - 0.8) / 0.2)); }
      this.comp.curve = c; }
    this.clipIn.connect(this.comp);
    this.out = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.master.connect(this.clipIn); this.comp.connect(this.out); this.out.connect(ctx.destination);
    this.out.connect(this.analyser);

    this.reverbIn = ctx.createGain();
    this.convolver = ctx.createConvolver();
    this.reverbOut = ctx.createGain();
    this.reverbIn.connect(this.convolver); this.convolver.connect(this.reverbOut); this.reverbOut.connect(this.master);

    this.noiseLong = this.makeNoise(false);
    this.noiseShort = this.makeNoise(true);
    this.setReverb(3.2, 0.8);
  }

  // NES-style LFSR noise. short=true gives the metallic 93-step loop.
  makeNoise(short) {
    const ctx = this.ctx;
    const N = short ? 93 * 8 : 32767;
    const buf = ctx.createBuffer(1, N, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let reg = 1;
    for (let i = 0; i < N; i++) {
      const b0 = reg & 1;
      const tap = short ? (reg >> 6) & 1 : (reg >> 1) & 1;
      reg = (reg >> 1) | ((b0 ^ tap) << 14);
      d[i] = b0 ? 0.8 : -0.8;
    }
    return buf;
  }

  setReverb(decay, wet) {
    decay = clamp(decay || 3, 0.3, 8);
    if (Math.abs(decay - this.irDecay) > 0.01) {
      this.irDecay = decay;
      const ctx = this.ctx, sr = ctx.sampleRate;
      const pre = Math.floor(0.018 * sr);
      const len = Math.floor(sr * (decay + 0.2));
      const buf = ctx.createBuffer(2, len, sr);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let lp = 0;
        for (let i = pre; i < len; i++) {
          const n = Math.random() * 2 - 1;
          lp += (n - lp) * 0.42;
          d[i] = lp * Math.exp(-6.9 * (i - pre) / (sr * decay));
        }
        // a few stone-wall early reflections
        [0.011, 0.023, 0.037, 0.052].forEach((t, k) => {
          const idx = pre + Math.floor((t + c * 0.003) * sr);
          if (idx < len) d[idx] += 0.5 / (k + 1);
        });
      }
      this.convolver.buffer = buf;
    }
    this.reverbOut.gain.value = clamp(wet ?? 0.8, 0, 1.5);
  }

  setMaster(v) { this.out.gain.setTargetAtTime(clamp(v, 0, 1.5), this.ctx.currentTime, 0.02); }

  // ---------- waveforms ----------
  pulseWave(duty) {
    const H = 256, re = new Float32Array(H + 1), im = new Float32Array(H + 1);
    for (let n = 1; n <= H; n++) {
      re[n] = (2 / (n * Math.PI)) * Math.sin(2 * Math.PI * n * duty);
      im[n] = (2 / (n * Math.PI)) * (1 - Math.cos(2 * Math.PI * n * duty));
    }
    return this.ctx.createPeriodicWave(re, im);
  }
  // exact Fourier series of a stepped (zero-order-hold) wavetable, so it keeps its gritty edges
  steppedWave(vals) {
    const N = vals.length, H = 160;
    const re = new Float32Array(H + 1), im = new Float32Array(H + 1);
    const v = vals.map(x => x / 7.5 - 1);
    for (let k = 1; k <= H; k++) {
      let a = 0, b = 0;
      for (let j = 0; j < N; j++) {
        const t0 = 2 * Math.PI * k * j / N, t1 = 2 * Math.PI * k * (j + 1) / N;
        a += v[j] * (Math.sin(t1) - Math.sin(t0));
        b += v[j] * (Math.cos(t0) - Math.cos(t1));
      }
      re[k] = a / (Math.PI * k); im[k] = b / (Math.PI * k);
    }
    return this.ctx.createPeriodicWave(re, im);
  }
  getWave(type, inst) {
    let key = type;
    if (type === 'custom') key = 'custom:' + (inst.table || []).join(',');
    if (this.waveCache.has(key)) return this.waveCache.get(key);
    let w;
    if (type === 'pulse12') w = this.pulseWave(0.125);
    else if (type === 'pulse25') w = this.pulseWave(0.25);
    else if (type === 'square') w = this.pulseWave(0.5);
    else if (type === 'tri4') {
      const t = []; for (let i = 0; i < 16; i++) t.push(15 - i); for (let i = 0; i < 16; i++) t.push(i);
      w = this.steppedWave(t);
    } else if (type === 'custom') w = this.steppedWave((inst.table && inst.table.length === 32) ? inst.table : DEFAULT_INST.table);
    if (w) this.waveCache.set(key, w);
    return w;
  }

  // ---------- channel strips ----------
  makeStrip() {
    const ctx = this.ctx;
    const s = {};
    s.input = ctx.createGain();
    s.shaper = ctx.createWaveShaper(); s.shaper.oversample = '2x';
    s.driveOut = ctx.createGain();
    s.crusher = new AudioWorkletNode(ctx, 'mm-crusher', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    s.trem = ctx.createGain();
    s.tremLfo = ctx.createOscillator(); s.tremDepth = ctx.createGain(); s.tremDepth.gain.value = 0;
    s.tremLfo.connect(s.tremDepth); s.tremDepth.connect(s.trem.gain); s.tremLfo.start();
    s.pan = ctx.createStereoPanner();
    s.vol = ctx.createGain();
    s.mute = ctx.createGain();
    s.dc = ctx.createBiquadFilter(); s.dc.type = 'highpass'; s.dc.frequency.value = 22; s.dc.Q.value = 0.6;
    s.input.connect(s.shaper); s.shaper.connect(s.driveOut); s.driveOut.connect(s.crusher);
    s.crusher.connect(s.dc); s.dc.connect(s.trem); s.trem.connect(s.pan); s.pan.connect(s.vol); s.vol.connect(s.mute);
    s.mute.connect(this.master);
    // echo
    s.echoSend = ctx.createGain(); s.echoSend.gain.value = 0;
    s.delay = ctx.createDelay(2.0);
    s.echoFilt = ctx.createBiquadFilter(); s.echoFilt.type = 'lowpass'; s.echoFilt.frequency.value = 3800;
    s.echoFb = ctx.createGain();
    s.mute.connect(s.echoSend); s.echoSend.connect(s.delay); s.delay.connect(s.echoFilt);
    s.echoFilt.connect(s.echoFb); s.echoFb.connect(s.delay); s.echoFilt.connect(this.master);
    // reverb send
    s.revSend = ctx.createGain(); s.revSend.gain.value = 0;
    s.mute.connect(s.revSend); s.revSend.connect(this.reverbIn);
    s.lastDrive = -1;
    return s;
  }

  setParam(param, v) {
    param.setTargetAtTime(v, this.ctx.currentTime, 0.015);
  }

  updateStrip(s, ch, audible) {
    const inst = ch.inst;
    const drive = clamp(inst.drive || 0, 0, 1);
    if (Math.abs(drive - s.lastDrive) > 1e-4) {
      s.lastDrive = drive;
      if (drive < 0.001) { s.shaper.curve = null; s.driveOut.gain.value = 1; }
      else {
        const k = 1 + drive * 45, n = 2048, c = new Float32Array(n), norm = Math.tanh(k);
        for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
        s.shaper.curve = c;
        s.driveOut.gain.value = 1 / (1 + drive * 1.6);
      }
    }
    s.crusher.parameters.get('bits').value = clamp(inst.bits ?? 16, 1, 16);
    s.crusher.parameters.get('reduce').value = clamp(inst.crush ?? 1, 1, 64);
    const td = clamp(inst.trem || 0, 0, 1);
    this.setParam(s.trem.gain, 1 - td / 2);
    this.setParam(s.tremDepth.gain, td / 2);
    s.tremLfo.frequency.value = clamp(inst.tremRate || 6, 0.1, 30);
    this.setParam(s.pan.pan, clamp(ch.pan || 0, -1, 1));
    this.setParam(s.vol.gain, clamp(ch.vol ?? 0.8, 0, 1.5));
    this.setParam(s.mute.gain, audible ? 1 : 0);
    this.setParam(s.echoSend.gain, clamp(inst.echo || 0, 0, 1));
    s.delay.delayTime.setTargetAtTime(clamp(inst.echoTime || 0.3, 0.01, 1.99), this.ctx.currentTime, 0.03);
    this.setParam(s.echoFb.gain, clamp(inst.echoFb || 0, 0, 0.92));
    this.setParam(s.revSend.gain, clamp(inst.reverb || 0, 0, 1));
  }

  syncChannels(project) {
    const anySolo = project.channels.some(c => c.solo);
    const ids = new Set();
    for (const ch of project.channels) {
      ids.add(ch.id);
      let s = this.strips.get(ch.id);
      if (!s) { s = this.makeStrip(); this.strips.set(ch.id, s); }
      const audible = !ch.mute && (!anySolo || ch.solo);
      this.updateStrip(s, ch, audible);
    }
    for (const [id, s] of this.strips) {
      if (!ids.has(id)) {
        try { s.mute.disconnect(); s.echoFilt.disconnect(); s.tremLfo.stop(); } catch (e) { /* ignore */ }
        this.strips.delete(id);
      }
    }
    this.setReverb(project.reverbDecay ?? 3.2, project.reverbWet ?? 0.8);
    this.setMaster(project.masterVol ?? 0.8);
    this.gTranspose = project.transpose || 0;
    this.gTune = project.tune || 0;
  }

  // ---------- voices ----------
  // Schedules one note. dur=null means "live" (held until release()).
  // slides: optional FL-style slide-note bends for this voice, [{at, dur, semi}] in seconds from t;
  // semi is the total offset from the note's own pitch once that slide is done.
  scheduleNote(ch, pitch, t, dur, vel = 0.8, slides = null) {
    const ctx = this.ctx;
    const strip = this.strips.get(ch.id);
    if (!strip) return null;
    const inst = { ...DEFAULT_INST, ...ch.inst };
    pitch = pitch + (inst.transpose || 0) + (this.gTranspose || 0);
    t = Math.max(t, ctx.currentTime + 0.001);
    const live = dur == null;
    const peak = clamp(vel, 0, 1) * inst.gain;
    // SoundFont regions for this key/velocity; their envelope replaces ours unless SF ENVELOPE is off
    let A = inst.a, H = 0, D = inst.d, S = inst.s, R = inst.r, DL = 0, sfz = null;
    if (inst.wave === 'soundfont' || inst.wave2 === 'soundfont') {
      sfz = regionsFor(inst, pitch, Math.round(clamp(vel, 0, 1) * 127));
      const onlySF = inst.wave === 'soundfont' && (!inst.wave2 || inst.wave2 === 'none' || inst.wave2 === 'soundfont');
      if ((!sfz || !sfz.length) && onlySF) return null;
      if (sfz && sfz.length && inst.sfEnv !== false) {
        const e = sfz[0].env;
        DL = Math.min(e.delay, 5); A = e.attack; H = Math.min(e.hold, 20);
        D = e.decay * 3 / 11.5; S = e.sustain; R = Math.min(e.release, 12) * 4 / 11.5; // SF times are to -100 dB
      }
    }
    const a = Math.max(0.002, A), d = Math.max(0.005, D), s = clamp(S, 0, 1), r = Math.max(0.005, R), h = Math.max(0, H);

    const env = ctx.createGain(); env.gain.value = 0;
    env.connect(strip.input);
    let dest = env, filt = null;
    if (inst.filter && inst.filter !== 'none') {
      filt = ctx.createBiquadFilter();
      filt.type = inst.filter;
      filt.Q.value = clamp(inst.q || 1, 0.1, 20);
      const base = clamp(inst.cutoff, 30, 20000);
      if (inst.fenv) {
        filt.frequency.setValueAtTime(clamp(base * Math.pow(2, inst.fenv), 30, 20000), t);
        filt.frequency.setTargetAtTime(base, t, Math.max(0.005, inst.fdecay) / 3);
      } else filt.frequency.value = base;
      filt.connect(env);
      dest = filt;
    }

    // envelope: (delay) attack, hold, decay -> sustain, release
    const g = env.gain;
    const t0 = t + DL;
    g.setValueAtTime(0, t);
    if (DL > 0) g.setValueAtTime(0, t0);
    let end;
    if (inst.oneShot) {
      g.linearRampToValueAtTime(peak, t0 + a);
      g.setTargetAtTime(0, t0 + a + h, d / 4);
      end = t0 + a + h + d * 2.2;
    } else if (live) {
      g.linearRampToValueAtTime(peak, t0 + a);
      if (h > 0) g.setValueAtTime(peak, t0 + a + h);
      g.setTargetAtTime(peak * s, t0 + a + h, d / 3);
      end = t + 600;
    } else {
      dur = Math.max(0.01, dur);
      const rel = t + dur;
      let relVal;
      if (rel <= t0) relVal = 0;
      else if (rel <= t0 + a) { relVal = peak * (rel - t0) / a; g.linearRampToValueAtTime(relVal, rel); }
      else {
        g.linearRampToValueAtTime(peak, t0 + a);
        if (rel <= t0 + a + h) relVal = peak;
        else {
          if (h > 0) g.setValueAtTime(peak, t0 + a + h);
          g.setTargetAtTime(peak * s, t0 + a + h, d / 3);
          relVal = peak * s + (peak - peak * s) * Math.exp(-(rel - t0 - a - h) / (d / 3));
        }
        g.setValueAtTime(relVal, rel);
      }
      g.setTargetAtTime(0, rel, r / 4);
      end = rel + r * 1.8;
    }

    const srcs = [];
    const arp = parseArp(inst.arp);
    const lfo = inst.vibDepth > 0 ? ctx.createOscillator() : null;
    let lg = null;
    if (lfo) {
      lfo.frequency.value = clamp(inst.vibRate, 0.1, 30);
      lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.setValueAtTime(0, t + inst.vibDelay);
      lg.gain.linearRampToValueAtTime(inst.vibDepth, t + inst.vibDelay + 0.25);
      lfo.connect(lg);
    }

    const pitchMods = (src, rateParam, base, baseDet) => {
      rateParam.value = base;
      if (src.detune) {
        if (inst.pitchAmt && (live || !inst.sweepMin || dur >= inst.sweepMin)) {
          src.detune.setValueAtTime(baseDet + inst.pitchAmt * 100, t);
          if (inst.pitchLin) src.detune.linearRampToValueAtTime(baseDet, t + Math.max(0.003, inst.pitchTime));
          else src.detune.setTargetAtTime(baseDet, t, Math.max(0.003, inst.pitchTime) / 3);
        } else src.detune.value = baseDet;
        if (slides && slides.length && !live) {
          let prev = 0;
          for (const sl of slides) {
            const t1 = t + Math.max(0, sl.at), t2 = t1 + Math.max(0.005, sl.dur);
            src.detune.setValueAtTime(baseDet + prev * 100, t1);
            src.detune.linearRampToValueAtTime(baseDet + sl.semi * 100, t2);
            prev = sl.semi;
          }
        }
        if (lg) lg.connect(src.detune);
      }
      if (arp.length > 1) {
        const step = 1 / clamp(inst.arpRate || 24, 1, 120);
        const stopAt = Math.min(end, t + 60);
        for (let k = 0, tt = t; tt < stopAt && k < 4000; k++, tt += step) rateParam.setValueAtTime(base * Math.pow(2, arp[k % arp.length] / 12), tt);
      }
    };
    const addSF = (semi, det, level) => {
      if (!sfz || !sfz.length || level <= 0) return;
      const og = ctx.createGain(); og.gain.value = level; og.connect(dest);
      const n = clamp(inst.unison | 0, 1, 5);
      for (const z of sfz) {
        const buf = regionBuffer(z.font, z);
        let node = og;
        if (z.filterHz < 16000) {
          const f = ctx.createBiquadFilter(); f.type = 'lowpass';
          f.frequency.value = clamp(z.filterHz, 30, 20000); f.Q.value = clamp(z.filterQ || 0.707, 0.1, 20);
          f.connect(node); node = f;
        }
        if (z.pan) { const p = ctx.createStereoPanner(); p.pan.value = z.pan; p.connect(node); node = p; }
        const zg = ctx.createGain(); zg.gain.value = Math.pow(10, (z.gainDb || 0) / 20); zg.connect(node);
        const key = (z.fixedKey >= 0 ? z.fixedKey : pitch) + semi;
        const base = Math.pow(2, ((key - z.root) * (z.scaleTuning ?? 100) + (z.tune || 0)) / 1200);
        for (let u = 0; u < n; u++) {
          const spread = n === 1 ? 0 : (u / (n - 1) * 2 - 1) * (inst.detune || 0);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          if (z.loop && z.loopEnd > z.loopStart) { src.loop = true; src.loopStart = z.loopStart / buf.sampleRate; src.loopEnd = Math.min(buf.duration, z.loopEnd / buf.sampleRate); }
          src._off = 0;
          pitchMods(src, src.playbackRate, base, det + spread + (inst.tune || 0) + (this.gTune || 0));
          const ug = ctx.createGain(); ug.gain.value = 1 / Math.sqrt(n);
          src.connect(ug); ug.connect(zg);
          srcs.push(src);
        }
      }
    };
    const addOsc = (wave, semi, det, level) => {
      if (level <= 0) return;
      if (wave === 'soundfont') { addSF(semi, det, level); return; }
      const og = ctx.createGain(); og.gain.value = level; og.connect(dest);
      const n = clamp(inst.unison | 0, 1, 5);
      for (let u = 0; u < n; u++) {
        const spread = n === 1 ? 0 : (u / (n - 1) * 2 - 1) * (inst.detune || 0);
        let src, rateParam, base;
        if (wave === 'sample') {
          const buf = getSample(inst.sample, inst.sRev);
          if (!buf) continue;
          src = ctx.createBufferSource();
          src.buffer = buf;
          const D = buf.duration;
          const st = clamp(inst.sStart || 0, 0, 0.995) * D, en = Math.max(st + 0.002, clamp(inst.sEnd ?? 1, 0.005, 1) * D);
          if (inst.sLoop) {
            src.loop = true;
            src.loopStart = clamp(Math.max(inst.sLoopStart ?? 0, inst.sStart || 0), 0, 0.995) * D;
            src.loopEnd = en;
            if (src.loopEnd - src.loopStart < 0.002) src.loopStart = st;
          } else src._len = en - st;
          src._off = st;
          rateParam = src.playbackRate;
          base = Math.pow(2, (pitch + semi - (inst.sRoot ?? 60)) / 12);
        } else if (NOISE.has(wave)) {
          src = ctx.createBufferSource();
          src.buffer = wave === 'metal' ? this.noiseShort : this.noiseLong;
          src.loop = true;
          rateParam = src.playbackRate;
          base = clamp(Math.pow(2, (pitch + semi - 60) / 12), 0.03, 16);
        } else {
          src = ctx.createOscillator();
          const pw = this.getWave(wave, inst);
          if (pw) src.setPeriodicWave(pw);
          else src.type = wave === 'saw' ? 'sawtooth' : (wave === 'sine' ? 'sine' : 'triangle');
          rateParam = src.frequency;
          base = midiToFreq(pitch + semi);
        }
        pitchMods(src, rateParam, base, det + spread + (inst.tune || 0) + (this.gTune || 0));
        const ug = ctx.createGain(); ug.gain.value = 1 / Math.sqrt(n);
        src.connect(ug); ug.connect(og);
        srcs.push(src);
      }
    };
    const two = inst.wave2 && inst.wave2 !== 'none';
    const m = clamp(inst.mix2, 0, 1);
    addOsc(inst.wave, 0, 0, two ? Math.min(1, 2 * (1 - m)) : 1);
    if (two) addOsc(inst.wave2, inst.semi2 || 0, inst.det2 || 0, Math.min(1, 2 * m));

    if (!srcs.length) { try { env.disconnect(); } catch (e) { /* */ } return null; } // e.g. sample not loaded yet
    const voice = { env, srcs, lfo, r, live, end };
    for (const src of srcs) {
      if (src._off != null) src.start(t, src._off, src._len);
      else src.start(t);
      src.stop(end + 0.03);
    }
    if (lfo) { lfo.start(t); lfo.stop(end + 0.03); }
    const last = srcs[srcs.length - 1];
    if (last) last.onended = () => { this.voices.delete(voice); try { env.disconnect(); } catch (e) { /* */ } };
    this.voices.add(voice);
    voice.release = () => {
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setTargetAtTime(0, now, r / 4);
      const e2 = now + r * 1.8 + 0.03;
      for (const src of srcs) { try { src.stop(e2); } catch (e) { /* */ } }
      if (lfo) try { lfo.stop(e2); } catch (e) { /* */ }
    };
    return voice;
  }

  panic() {
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      try {
        v.env.gain.cancelScheduledValues(now);
        v.env.gain.setValueAtTime(v.env.gain.value, now);
        v.env.gain.setTargetAtTime(0, now, 0.012);
        for (const s of v.srcs) s.stop(now + 0.08);
        if (v.lfo) v.lfo.stop(now + 0.08);
      } catch (e) { /* */ }
    }
  }
}

// ---------- timeline ----------
export function stepTime(step, stepDur, swing) {
  let t = step * stepDur;
  const fl = Math.floor(step + 1e-6);
  if (swing && fl % 2 === 1 && Math.abs(step - fl) < 1e-6) t += swing * stepDur * 0.5;
  return t;
}

export function patternLen(pat) { return Math.max(1, pat?.bars || 1) * 16; }

export function buildEvents(project, mode, patId) {
  const chMap = new Map(project.channels.map(c => [c.id, c]));
  const patMap = new Map(project.patterns.map(p => [p.id, p]));
  const ev = [];
  const addPat = (pat, off, limit) => {
    for (const cid of Object.keys(pat.notes || {})) {
      const ch = chMap.get(cid);
      if (!ch) continue;
      for (const n of pat.notes[cid]) {
        if (n.s >= limit) continue;
        // pat.ring (set on patterns imported from tracker modules): notes keep sounding past the
        // pattern's end, the way a tracker sample keeps playing into the next pattern
        ev.push({ s: n.s + off, l: pat.ring ? n.l : Math.min(n.l, limit - n.s), p: n.p, v: n.v ?? 0.8, ch, sl: !!n.sl });
      }
    }
  };
  let len = 16;
  if (mode === 'song' && project.playlist.clips.length) {
    len = 0;
    for (const c of project.playlist.clips) {
      const pat = patMap.get(c.pat);
      if (!pat) continue;
      const pl = patternLen(pat);
      addPat(pat, c.bar * 16, pl);
      len = Math.max(len, c.bar * 16 + pl);
    }
    len = Math.max(16, len);
  } else {
    const pat = patMap.get(patId) || project.patterns[0];
    if (pat) { len = patternLen(pat); addPat(pat, 0, len); }
  }
  ev.sort((a, b) => a.s - b.s);
  return { events: applySlides(ev), len };
}

// FL Studio-style slide notes. A slide note makes no sound of its own: every normal note on the same
// channel that is sounding when it starts bends to it over the slide note's length, then stays there.
// The bend is the distance from the highest sounding note to the slide note, so chords keep their shape.
// Slide notes that start while nothing is sounding on their channel are silent, as in FL Studio.
// Normal notes get .slides = [{s, l, semi}] (steps; semi = offset from the note's own pitch).
export function applySlides(ev) {
  if (!ev.some(e => e.sl)) return ev;
  const byCh = new Map();
  for (const e of ev) { if (!byCh.has(e.ch)) byCh.set(e.ch, []); byCh.get(e.ch).push(e); }
  for (const list of byCh.values()) {
    const slides = list.filter(e => e.sl);
    if (!slides.length) continue;
    const notes = list.filter(e => !e.sl);
    for (const n of notes) n.cur = n.p;
    for (const sn of slides) { // already in time order
      const on = notes.filter(n => n.s <= sn.s && sn.s < n.s + n.l);
      if (!on.length) continue;
      const shift = sn.p - Math.max(...on.map(n => n.cur));
      for (const n of on) {
        n.cur += shift;
        (n.slides || (n.slides = [])).push({ s: sn.s, l: sn.l, semi: n.cur - n.p });
      }
    }
  }
  return ev.filter(e => !e.sl);
}
// seconds from the note's start to each slide, with swing applied the same way as note starts
function slideTimes(e, stepDur, swing) {
  if (!e.slides) return null;
  const t0 = stepTime(e.s, stepDur, swing);
  return e.slides.map(x => {
    const a = stepTime(x.s, stepDur, swing);
    return { at: a - t0, dur: stepTime(x.s + x.l, stepDur, swing) - a, semi: x.semi };
  });
}

export class Transport {
  constructor(engine, getProject) {
    this.engine = engine;
    this.getProject = getProject;
    this.playing = false;
    this.loop = true;
  }
  get ctx() { return this.engine.ctx; }
  play(mode, patId, startStep = 0) {
    this.stop();
    this.mode = mode; this.patId = patId;
    const pr = this.getProject();
    this.swing = pr.swing || 0;
    this.stepDur = 60 / pr.bpm / 4;
    this.rebuild();
    if (startStep >= this.len) startStep = 0;
    this.loopStart = this.ctx.currentTime + 0.06 - startStep * this.stepDur;
    this.schedPos = startStep;
    this.endTime = null;
    this.playing = true;
    this.timer = setInterval(() => this.tick(), 20);
    this.tick();
  }
  rebuild() {
    const r = buildEvents(this.getProject(), this.mode, this.patId);
    this.events = r.events; this.len = r.len;
  }
  invalidate() { if (this.playing) this.rebuild(); }
  setTempo(bpm, swing) {
    this.swing = swing || 0;
    const nd = 60 / bpm / 4;
    if (this.playing) {
      const now = this.ctx.currentTime;
      const pos = (now - this.loopStart) / this.stepDur;
      this.loopStart = now - pos * nd;
    }
    this.stepDur = nd;
  }
  lowerBound(s) {
    let lo = 0, hi = this.events.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.events[mid].s < s) lo = mid + 1; else hi = mid; }
    return lo;
  }
  tick() {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    if (this.endTime != null) { if (now > this.endTime + 0.05) this.stop(true); return; }
    const horizon = now + 0.15;
    for (let guard = 0; guard < 32; guard++) {
      const endStep = (horizon - this.loopStart) / this.stepDur;
      if (this.schedPos >= this.len) { this.wrap(); continue; }
      const upto = Math.min(endStep, this.len);
      if (upto > this.schedPos) {
        for (let i = this.lowerBound(this.schedPos); i < this.events.length && this.events[i].s < upto; i++) {
          const e = this.events[i];
          const time = this.loopStart + stepTime(e.s, this.stepDur, this.swing);
          this.engine.scheduleNote(e.ch, e.p, time, e.l * this.stepDur * 0.98, e.v, slideTimes(e, this.stepDur, this.swing));
        }
        this.schedPos = upto;
      }
      if (endStep >= this.len) {
        if (!this.loop && this.mode === 'song') { this.endTime = this.loopStart + this.len * this.stepDur; return; }
        this.wrap();
        continue;
      }
      break;
    }
  }
  wrap() { this.loopStart += this.len * this.stepDur; this.schedPos = 0; }
  position() {
    if (!this.playing) return -1;
    let p = (this.ctx.currentTime - this.loopStart) / this.stepDur;
    if (p < 0) p += this.len;
    return Math.max(0, p);
  }
  stop(natural) {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const was = this.playing;
    this.playing = false;
    if (!natural) this.engine.panic();
    if (was && this.onStop) this.onStop();
  }
}

// ---------- offline render ----------
export async function renderOffline(project, mode, patId, sampleRate = 44100) {
  const { events, len } = buildEvents(project, mode, patId);
  const stepDur = 60 / project.bpm / 4;
  const tail = 3.5;
  const total = len * stepDur + tail;
  await ensureProjectSamples(project);
  const off = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);
  const eng = new Engine(off);
  await eng.init();
  eng.syncChannels(project);
  for (const e of events) {
    eng.scheduleNote(e.ch, e.p, 0.02 + stepTime(e.s, stepDur, project.swing || 0), e.l * stepDur * 0.98, e.v, slideTimes(e, stepDur, project.swing || 0));
  }
  return off.startRendering();
}

export function encodeWav(buf) {
  const ch = buf.numberOfChannels, sr = buf.sampleRate, n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = []; for (let c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
  let peak = 0;
  for (let c = 0; c < ch; c++) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(chans[c][i]));
  const norm = peak > 0.99 ? 0.99 / peak : 1;
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = clamp(chans[c][i] * norm, -1, 1);
    data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return { blob: new Blob([data.buffer], { type: 'audio/wav' }), peak };
}
