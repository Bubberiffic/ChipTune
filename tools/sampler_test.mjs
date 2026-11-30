import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(1000);
const st = () => page.textContent('#status');

// 1) import via FILE menu
await page.click('.menu[data-menu=file]');
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('IMPORT AUDIO / SOUNDFONT...').click()]);
await fc.setFiles(['/tmp/aud/Instrument_Sample.mp3']);
await page.waitForFunction(() => window.mmApp.selChannel()?.inst.wave === 'sample', null, { timeout: 15000 });
await page.waitForTimeout(800);
console.log('1 import:', JSON.stringify(await page.evaluate(() => { const c = mmApp.selChannel(); return { name: c.name, sample: c.inst.sample, root: c.inst.sRoot, tune: c.inst.tune, step: c.stepPitch }; })), '| status:', await st());
console.log('  Samples folder:', fs.readdirSync('/tmp/mmrun/Samples'));
await page.screenshot({ path: out + '/70-sampler.png' });

// 2) multiple files + drum (no pitch) via drag & drop
await page.evaluate(async () => {
  const mk = async (n) => new File([await (await fetch('data:application/octet-stream;base64,' + n.b64)).blob()], n.name);
  window.__drop = mk;
}, null);
const b64 = n => fs.readFileSync('/tmp/aud/' + n).toString('base64');
await page.evaluate(async (files) => {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: 'audio/wav' }));
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [{ name: 'Test Tone G3.wav', b64: b64('Test Tone G3.wav') }, { name: 'Test Drum.wav', b64: b64('Test Drum.wav') }]);
await page.waitForFunction(() => window.mmApp.project.channels.length >= 8, null, { timeout: 15000 });
await page.waitForTimeout(500);
console.log('2 drop:', JSON.stringify(await page.evaluate(() => mmApp.project.channels.slice(-2).map(c => ({ name: c.name, root: c.inst.sRoot, tune: c.inst.tune })))), '| status:', await st());

// 3) render check: pitch accuracy of samplers, transpose & tune
const res = await page.evaluate(async () => {
  const E = await import('/js/engine.js'); const P = await import('/js/project.js');
  const base = mmApp.project;
  const measure = async (chIdx, note, mods = {}) => {
    const pr = structuredClone(base); Object.assign(pr, mods); pr.bpm = 120; pr.reverbWet = 0;
    const ch = pr.channels[chIdx];
    pr.channels.forEach(c => c.solo = c.id === ch.id);
    const pat = pr.patterns[0]; pat.notes = { [ch.id]: [{ s: 0, l: 4, p: note, v: 0.8 }] }; pat.bars = 1;
    const buf = await E.renderOffline(pr, 'pattern', pat.id, 44100);
    const d = buf.getChannelData(0); const sr = 44100;
    // autocorrelation f0 on 60-260 ms (after the sample's attack)
    const s0 = Math.floor(0.17 * sr), N = 4096; let best = 0, bt = 0;
    for (let tau = 40; tau < 1200; tau++) { let c = 0; for (let j = 0; j < N; j++) c += d[s0 + j] * d[s0 + j + tau]; if (c > best) { best = c; bt = tau; } }
    // refine with parabolic interpolation
    const ac = t => { let c = 0; for (let j = 0; j < N; j++) c += d[s0 + j] * d[s0 + j + t]; return c; };
    const y0 = ac(bt - 1), y1 = ac(bt), y2 = ac(bt + 1); const sh = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2);
    const hz = sr / (bt + sh); const midi = 69 + 12 * Math.log2(hz / 440);
    return `${P.noteName(note)}${mods.transpose ? ' transpose ' + mods.transpose : ''}${mods.tune ? ' tune ' + mods.tune : ''}: ${hz.toFixed(1)} Hz = ${P.noteName(Math.round(midi))} ${((midi - Math.round(midi)) * 100).toFixed(0)}c (expected ${P.noteName(note + (mods.transpose || 0))} ${mods.tune || 0}c)`;
  };
  const n = base.channels.length;
  return [await measure(n - 2, 67), await measure(n - 2, 72), await measure(n - 2, 67, { transpose: 2 }), await measure(n - 2, 67, { tune: 50 })];
});
console.log('3 pitch accuracy (Test Tone G3, recorded 30 cents sharp):'); for (const r of res) console.log('   ', r);

// 4) scale highlight + FIT
await page.evaluate(() => { const c = mmApp.project.channels[0]; mmApp.sel = c.id; const pat = mmApp.curPattern(); pat.notes[c.id] = [{ s: 0, l: 2, p: 61, v: .8 }, { s: 2, l: 2, p: 63, v: .8 }, { s: 4, l: 2, p: 64, v: .8 }, { s: 6, l: 2, p: 66, v: .8 }]; mmApp.changed('notes'); });
await page.click('#rack .row .chname');
await page.selectOption('#keySel', '0'); await page.selectOption('#scaleSel', 'major');
await page.screenshot({ path: out + '/71-scale.png' });
await page.click('#fitScale');
console.log('4 fit to C major:', await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].map(n => n.p).join(',')), '| status:', await st());

// 5) global transpose/tune inputs + save/reload with samples
await page.fill('#gTrans', '-3'); await page.press('#gTrans', 'Enter');
await page.fill('#gTune', '12'); await page.press('#gTune', 'Enter');
console.log('5 song pitch:', await page.evaluate(() => [mmApp.project.transpose, mmApp.project.tune, mmApp.engine.gTranspose, mmApp.engine.gTune].join(',')));
await page.keyboard.press('Control+Shift+S'); await page.waitForTimeout(200);
await page.fill('#modalBox input[type=text]', 'Sampler Test'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
await page.evaluate(() => { mmApp.dirty = false; });
await page.reload(); await page.waitForTimeout(1000);
await page.keyboard.press('Control+o'); await page.waitForTimeout(300);
await page.locator('.list .li', { hasText: 'Sampler Test' }).dblclick(); await page.waitForTimeout(1500);
const re = await page.evaluate(async () => { const S = await import('/js/samples.js'); return { trans: mmApp.project.transpose, tune: mmApp.project.tune, scale: mmApp.project.scale, loaded: mmApp.project.channels.filter(c => c.inst.wave === 'sample').map(c => !!S.sampleInfo(c.inst.sample)) }; });
console.log('5 reopened:', JSON.stringify(re));
// select the sampler and screenshot after reload
await page.evaluate(() => { const c = mmApp.project.channels.find(c => c.inst.sample === 'Instrument_Sample.mp3'); mmApp.sel = c.id; });
await page.locator('#rack .row .chname', { hasText: 'INSTRUMENT_SAMPLE' }).click(); await page.waitForTimeout(500);
await page.evaluate(() => { document.querySelector('#inst').scrollTop = 200; });
// toggle loop and drag the end marker
await page.locator('#inst button', { hasText: 'LOOP' }).click(); await page.waitForTimeout(300);
const cv = page.locator('.sampwave'); const bb = await cv.boundingBox();
await page.mouse.move(bb.x + bb.width - 2, bb.y + 40); await page.mouse.down(); await page.mouse.move(bb.x + bb.width * 0.6, bb.y + 40, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(300);
console.log('6 markers:', JSON.stringify(await page.evaluate(() => { const i = mmApp.selChannel().inst; return { loop: i.sLoop, start: i.sStart, end: i.sEnd, loopFrom: i.sLoopStart }; })));
await page.screenshot({ path: out + '/72-sampler-loop.png' });
// live play of the looping sampler (no errors, voice releases)
await page.keyboard.down('z'); await page.waitForTimeout(700); await page.keyboard.up('z'); await page.waitForTimeout(400);
console.log('7 voices after live note:', await page.evaluate(() => mmApp.engine.voices.size));
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
