// Tracker module import (MOD, XM, IT, FTM): structure, timing, slides, and the pitch of the rendered audio.
// Needs the test modules: python3 tools/make_test_modules.py /tmp/mods
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(900);
const fails = [];
const check = (name, ok, info = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name, info); if (!ok) fails.push(name); };

async function importFile(f, pickSong) {
  await page.setInputFiles('#importFile', '/tmp/mods/' + f);
  await page.waitForTimeout(300);
  if (await page.locator('#modalBox button', { hasText: 'DISCARD' }).count()) await page.locator('#modalBox button', { hasText: 'DISCARD' }).click();
  if (pickSong != null) { await page.waitForSelector('#modalBox h2:has-text("WHICH SONG?")'); await page.locator('#modalBox button').nth(pickSong).click(); }
  await page.waitForFunction(() => /Imported|Could not import/.test(document.querySelector('#status').textContent), null, { timeout: 15000 });
  let prev = '', cur = null; // the status line types itself out: wait until it stops changing
  while (cur !== prev) { prev = cur; await page.waitForTimeout(400); cur = await page.evaluate(() => document.querySelector('#status').textContent); }
  return cur;
}
const summary = () => page.evaluate(() => {
  const p = mmApp.project;
  const notes = ch => { const ns = []; for (const c of p.playlist.clips) { const pat = p.patterns.find(x => x.id === c.pat); for (const n of (pat.notes[ch.id] || [])) ns.push({ s: c.bar * 16 + n.s, p: n.p, l: n.l, v: n.v, sl: !!n.sl }); } return ns.sort((a, b) => a.s - b.s); };
  return { bpm: p.bpm, name: p.name, mode: mmApp.mode, channels: p.channels.map(c => ({ name: c.name, wave: c.inst.wave, sample: c.inst.sample, loop: c.inst.sLoop, notes: notes(c) })),
    patterns: p.patterns.map(x => ({ name: x.name, bars: x.bars, ring: x.ring })), clips: p.playlist.clips.map(c => [c.bar, p.patterns.find(x => x.id === c.pat).name]) };
});
// render the song with one channel soloed and measure its frequency between t0 and t1 (zero crossings)
const freq = (chName, t0, t1) => page.evaluate(async ([chName, t0, t1]) => {
  const E = await import('/js/engine.js');
  const p = JSON.parse(JSON.stringify(mmApp.project));
  for (const c of p.channels) c.solo = c.name === chName;
  const buf = await E.renderOffline(p, 'song', null);
  const d = buf.getChannelData(0), sr = buf.sampleRate, a = Math.floor((0.02 + t0) * sr), b = Math.floor((0.02 + t1) * sr);
  let n = 0; for (let i = a + 1; i < b; i++) if (d[i - 1] < 0 && d[i] >= 0) n++;
  return n / (t1 - t0);
}, [chName, t0, t1]);
const near = (f, want, tol = 0.03) => Math.abs(f - want) / want < tol;

// ---------------- MOD
let st = await importFile('test.mod');
let s = await summary();
console.log('MOD:', st);
check('MOD: bpm 125, song mode', s.bpm === 125 && s.mode === 'song', s.bpm + ' ' + s.mode);
check('MOD: 2 sampler channels (sine looped, noise one-shot)', s.channels.length === 2 && s.channels.every(c => c.wave === 'sample') && s.channels.find(c => c.name === 'sine').loop && !s.channels.find(c => c.name === 'noise').loop, JSON.stringify(s.channels.map(c => [c.name, c.sample, c.loop])));
check('MOD: repeated pattern reused (3 patterns, 4 clips)', JSON.stringify(s.clips) === JSON.stringify([[0, 'Pattern 00'], [4, 'Pattern 01'], [8, 'Pattern 00'], [12, 'Pattern 02']]), JSON.stringify(s.clips));
check('MOD: patterns let notes ring', s.patterns.every(p => p.ring && p.bars === 4));
const sine = s.channels.find(c => c.name === 'sine').notes;
check('MOD: tone porta became a slide note', sine.some(n => n.sl && n.s === 48 && n.p === 72), JSON.stringify(sine.filter(n => n.sl)));
check('MOD: note cut (EC3) = 0.5 step', sine.some(n => n.s === 4 && n.p === 62 && n.l === 0.5));
check('MOD: Cxx volume 32 = velocity 0.5', sine.some(n => n.s === 64 && n.v === 0.5));
check('MOD: song stops where it loops (201 rows)', Math.max(...s.channels.flatMap(c => c.notes.map(n => n.s + n.l))) === 201);
check('MOD: samples saved in the Samples folder', fs.existsSync('/tmp/mmrun/Samples/test 01 sine.wav') && fs.existsSync('/tmp/mmrun/Samples/test 02 noise.wav'));
let f = await freq('sine', 0.1, 1.8);
check('MOD: C-2 sine renders at 259 Hz', near(f, 7093789.2 / 856 / 32), f.toFixed(1));
await page.click('.tab[data-tab=playlist]').catch(() => {});
await page.screenshot({ path: out + '/mod_playlist.png' });

// ---------------- XM
st = await importFile('test.xm'); s = await summary();
console.log('XM:', st);
check('XM: bpm 300 (speed 3, BPM 150)', s.bpm === 300, s.bpm);
check('XM: keymap split -> 2 channels for instrument 2', s.channels.some(c => c.name === 'Split (low)') && s.channels.some(c => c.name === 'Split (high)'), s.channels.map(c => c.name).join(', '));
const lead = s.channels.find(c => c.name === 'Lead').notes;
check('XM: speed change doubles row length (G4 at step 16, slide at 24)', lead.some(n => n.s === 16 && n.p === 67 && n.l === 32) && lead.some(n => n.sl && n.s === 24 && n.p === 72), JSON.stringify(lead));
check('XM: key off ends the note (E4: 4 steps, vol column 0.5)', lead.some(n => n.s === 8 && n.p === 64 && n.l === 4 && n.v === 0.5));
f = await freq('Lead', 0.03, 0.38);
check('XM: C-4 with relative note +12 renders at 261.3 Hz', near(f, 16726 / 64), f.toFixed(1));
f = await freq('Lead', 0.85, 1.18);
check('XM: G-4 renders at 392 Hz', near(f, 16726 / 64 * Math.pow(2, 7 / 12)), f.toFixed(1));
f = await freq('Lead', 1.35, 2.3);
check('XM: after the slide it plays C-5 (523 Hz)', near(f, 16726 / 32), f.toFixed(1));

// ---------------- IT
st = await importFile('test.it'); s = await summary();
console.log('IT:', st);
check('IT: bpm 225 (speed 4, tempo 150)', s.bpm === 225, s.bpm);
const itSine = s.channels.find(c => /sine/.test(c.name))?.notes || [], itSq = s.channels.find(c => /square/.test(c.name))?.notes || [];
check('IT: compressed sample + keymap -> 2 channels', s.channels.length === 2 && itSine.length && itSq.length, s.channels.map(c => c.name).join(', '));
check('IT: SC2 cut (4.5 steps) and SD2 delay (starts 16.5)', itSq.some(n => n.s === 0 && n.l === 4.5) && itSq.some(n => n.s === 16.5 && n.p === 50), JSON.stringify(itSq));
check('IT: break into a +++ marker lands on row 4 of the next pattern (C-6 at 25)', itSine.some(n => n.s === 25 && n.p === 72 && n.l === 8), JSON.stringify(itSine));
check('IT: Gxx slide', itSine.some(n => n.sl && n.s === 12 && n.p === 67));
f = await freq(s.channels.find(c => /sine/.test(c.name)).name, 0.05, 0.5);
check('IT: compressed sine C-5 renders at 261.3 Hz', near(f, 8363 / 32), f.toFixed(1));
f = await freq(s.channels.find(c => /square/.test(c.name)).name, 0.03, 0.27);
check('IT: square C-4 renders at 261.3 Hz', near(f, 8363 / 16 / 2), f.toFixed(1));

// ---------------- FTM
st = await importFile('test.ftm', 0); s = await summary();
console.log('FTM:', st);
check('FTM: song picker shown, first song imported at 150 BPM', s.bpm === 150 && /song 1 of 2/.test(st), s.bpm);
const pulse = s.channels.find(c => c.name.startsWith('Pulse 1'));
check('FTM: pulse lead uses its 25% duty sequence', pulse && pulse.wave === 'pulse25', pulse?.wave);
check('FTM: triangle, noise (short mode) and DPCM channels', s.channels.some(c => c.wave === 'tri4') && s.channels.some(c => c.wave === 'metal') && s.channels.some(c => c.wave === 'sample' && /DPCM/.test(c.name)), s.channels.map(c => c.name + ':' + c.wave).join(', '));
check('FTM: sticky 3xx -> slide; HALT ends C-5', pulse.notes.some(n => n.sl && n.s === 13 && n.p === 67) && pulse.notes.some(n => n.s === 8 && n.l === 16) && pulse.notes.some(n => n.s === 24 && n.l === 4), JSON.stringify(pulse.notes));
check('FTM: frames become patterns named after them', JSON.stringify(s.clips) === JSON.stringify([[0, 'Frame 00'], [2, 'Frame 01'], [4, 'Frame 02']]), JSON.stringify(s.clips));
const inst = await page.evaluate(() => { const c = mmApp.project.channels.find(c => c.name.startsWith('Triangle')); return c.inst.arp; });
check('FTM: looping arpeggio sequence -> arp 0,4,7', inst === '0,4,7', inst);
f = await freq(pulse.name, 0.05, 0.75);
check('FTM: pulse C-4 renders at 261.6 Hz', near(f, 261.63), f.toFixed(1));
await page.click('.tab[data-tab=piano]');
await page.evaluate(() => { mmApp.sel = mmApp.project.channels[0].id; mmApp.setPattern(mmApp.project.patterns[0].id); mmApp.changed('channels'); });
await page.waitForTimeout(300);
await page.screenshot({ path: out + '/ftm_piano.png' });
// FTM second song
st = await importFile('test.ftm', 1); s = await summary();
check('FTM: second song can be picked', /song 2 of 2/.test(st) && s.bpm === 300 && s.channels[0].notes[0].p === 55, st);

// plays, saves and reopens with the ring flag
await page.keyboard.press('Space'); await page.waitForTimeout(1200); await page.keyboard.press('Space');
const saved = await page.evaluate(async () => {
  const P = await import('/js/project.js');
  return P.normalizeProject(JSON.parse(JSON.stringify(mmApp.project))).patterns.every(p => p.ring);
});
check('ring flag survives save/load', saved);

console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL OK');
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
