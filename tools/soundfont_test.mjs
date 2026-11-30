import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(1000);
const drop = async (paths) => page.evaluate(async (files) => {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name));
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, paths.map(p => ({ name: p.split('/').pop(), b64: fs.readFileSync(p).toString('base64') })));

// SF2: drop -> picker -> add two presets
await drop(['/tmp/sf/ChipTune Test.sf2']);
await page.waitForSelector('#modalBox .list .li', { timeout: 10000 });
console.log('picker shows:', await page.$$eval('#modalBox .list .li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())));
await page.screenshot({ path: out + '/80-sf-picker.png' });
await page.locator('#modalBox .list .li', { hasText: 'Test Keys' }).first().click(); await page.waitForTimeout(200);
await page.getByRole('button', { name: 'ADD AS CHANNEL' }).click(); await page.waitForTimeout(200);
await page.locator('#modalBox .list .li', { hasText: 'Test Kit' }).click();
await page.getByRole('button', { name: 'ADD AS CHANNEL' }).click(); await page.waitForTimeout(200);
await page.getByRole('button', { name: 'DONE' }).click();
// DLS
await drop(['/tmp/sf/ChipTune Test.dls']);
await page.waitForSelector('#modalBox .list .li', { timeout: 10000 });
console.log('DLS picker shows:', await page.$$eval('#modalBox .list .li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())));
await page.locator('#modalBox .list .li', { hasText: 'DLS Saw' }).dblclick(); await page.waitForTimeout(200);
await page.locator('#modalBox .list .li', { hasText: 'DLS Kit' }).dblclick(); await page.waitForTimeout(200);
await page.getByRole('button', { name: 'DONE' }).click();
console.log('channels:', await page.evaluate(() => mmApp.project.channels.slice(5).map(c => `${c.name} [${c.inst.sfFile} ${c.inst.sfBank}:${c.inst.sfProgram}] step ${c.stepPitch}`)));
console.log('Soundfonts folder:', fs.readdirSync('/tmp/mmrun/Soundfonts'));

// render + measure
const res = await page.evaluate(async () => {
  const E = await import('/js/engine.js'); const P = await import('/js/project.js');
  const sr = 44100;
  // f0: first strong autocorrelation peak (not the biggest one, which can be a multiple of the period)
  const f0 = (d, from) => { const s0 = Math.floor(from * sr), N = 4096, M = 1100, ac = new Float32Array(M + 2);
    for (let t = 0; t <= M + 1; t++) { let c = 0; for (let j = 0; j < N; j++) c += d[s0 + j] * d[s0 + j + t]; ac[t] = c; }
    let mx = 0; for (let t = 18; t <= M; t++) mx = Math.max(mx, ac[t]);
    let bt = 0; for (let t = 18; t <= M; t++) if (ac[t] > 0.8 * mx && ac[t] >= ac[t - 1] && ac[t] >= ac[t + 1]) { bt = t; break; }
    const y0 = ac[bt - 1], y1 = ac[bt], y2 = ac[bt + 1]; const sh = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2);
    return sr / (bt + sh); };
  const rms = (d, a, b) => { let s = 0, n = 0; for (let i = Math.floor(a * sr); i < Math.floor(b * sr); i++) { s += d[i] * d[i]; n++; } return Math.sqrt(s / n); };
  const out = [];
  const run = async (chName, note, steps = 4, extra = {}) => {
    const pr = structuredClone(mmApp.project); pr.bpm = 120; pr.reverbWet = 0; Object.assign(pr, extra);
    const ch = pr.channels.find(c => c.name === chName); pr.channels.forEach(c => { c.solo = c.id === ch.id; c.inst.reverb = 0; c.inst.echo = 0; });
    const pat = pr.patterns[0]; pat.bars = 2; pat.notes = { [ch.id]: [{ s: 0, l: steps, p: note, v: 0.8 }] };
    const buf = await E.renderOffline(pr, 'pattern', pat.id, sr); return buf.getChannelData(0);
  };
  const exp = (n) => 440 * Math.pow(2, (n - 69) / 12);
  for (const [name, note] of [['Test Keys', 57], ['Test Keys', 69], ['Test Keys', 84], ['DLS Saw', 57], ['DLS Saw', 64]]) {
    const d = await run(name, note); const hz = f0(d, 0.15);
    out.push(`${name} ${P.noteName(note)}: ${hz.toFixed(2)} Hz, expected ${exp(note).toFixed(2)} -> ${(1200 * Math.log2(hz / exp(note))).toFixed(1)} cents`);
  }
  // preset-level coarse tune (additive): Test Keys Up = program 5 (+12)
  { const pr = mmApp.project; const ch = pr.channels.find(c => c.name === 'Test Keys'); ch.inst.sfProgram = 5;
    const d = await run('Test Keys', 57); out.push(`Test Keys Up (preset +12) A3: ${f0(d, 0.15).toFixed(2)} Hz, expected 440.00`); ch.inst.sfProgram = 0; }
  // looping: 1 s samples held for 3 s (24 steps @120bpm = 3 s)
  for (const name of ['Test Keys', 'DLS Saw']) { const d = await run(name, 57, 24); out.push(`${name} loop: level at 0.5s ${rms(d, 0.4, 0.6).toFixed(3)}, at 2.5s ${rms(d, 2.4, 2.6).toFixed(3)} (sample is only 1 s long)`); }
  // release (SF2 release 0.3 s): level 0.15 s and 0.6 s after note-off at 0.5 s
  { const d = await run('Test Keys', 57, 2); const db = v => (20 * Math.log10(v)).toFixed(0); const h = rms(d, 0.15, 0.24); out.push(`Test Keys release (0.3 s to silence): held ${db(h)} dB, +30 ms ${db(rms(d, 0.27, 0.29))} dB, +90 ms ${db(rms(d, 0.33, 0.35))} dB, +300 ms ${db(rms(d, 0.54, 0.56) + 1e-9)} dB`); }
  // drums
  for (const [name, n] of [['Test Kit', 36], ['Test Kit', 38], ['Test Kit', 40], ['DLS Kit', 36]]) { const d = await run(name, n, 1); out.push(`${name} key ${n}: level ${rms(d, 0.0, 0.15).toFixed(3)}`); }
  // global transpose applies to soundfonts too
  { const d = await run('DLS Saw', 57, 4, { transpose: 12 }); out.push(`DLS Saw A3 with song transpose +12: ${f0(d, 0.15).toFixed(2)} Hz, expected 440.00`); }
  return out;
});
for (const r of res) console.log('  ' + r);

// instrument panel + save/reopen
await page.evaluate(() => { const c = mmApp.project.channels.find(c => c.name === 'Test Keys'); mmApp.sel = c.id; });
await page.locator('#rack .row .chname', { hasText: 'TEST KEYS' }).click(); await page.waitForTimeout(300);
await page.screenshot({ path: out + '/81-sf-panel.png' });
await page.keyboard.press('Control+Shift+S'); await page.waitForTimeout(200);
await page.fill('#modalBox input[type=text]', 'Soundfont Test'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
await page.evaluate(() => { mmApp.dirty = false; }); await page.reload(); await page.waitForTimeout(1000);
await page.keyboard.press('Control+o'); await page.waitForTimeout(300);
await page.locator('.list .li', { hasText: 'Soundfont Test' }).dblclick(); await page.waitForTimeout(1500);
console.log('reopened, fonts loaded:', await page.evaluate(async () => { const S = await import('/js/soundfont.js'); return mmApp.project.channels.filter(c => c.inst.wave === 'soundfont').map(c => c.name + ':' + !!S.getFont(c.inst.sfFile)); }));
// live play
await page.locator('#rack .row .chname', { hasText: 'DLS SAW' }).click(); await page.waitForTimeout(200);
await page.keyboard.down('z'); await page.waitForTimeout(500); await page.keyboard.up('z'); await page.waitForTimeout(900);
console.log('voices after live note:', await page.evaluate(() => mmApp.engine.voices.size));
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
