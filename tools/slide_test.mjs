// FL Studio-style slide notes: the slide rules, the rendered pitch, and the piano roll UI.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(900);
const fails = [];
const check = (name, ok, info = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name, info); if (!ok) fails.push(name); };

// 1. slide rules
const rules = await page.evaluate(async () => {
  const { applySlides } = await import('/js/engine.js');
  const A = { id: 'a' }, B = { id: 'b' };
  const N = (s, l, p, sl, ch = A) => ({ s, l, p, v: 0.8, ch, sl: !!sl });
  const strip = ev => ev.map(e => ({ s: e.s, p: e.p, slides: e.slides || null }));
  return {
    mono: strip(applySlides([N(0, 8, 60), N(4, 2, 64, 1)])),
    chord: strip(applySlides([N(0, 8, 60), N(0, 8, 64), N(4, 2, 67, 1)])),
    chain: strip(applySlides([N(0, 16, 60), N(4, 2, 64, 1), N(8, 4, 55, 1)])),
    lone: strip(applySlides([N(0, 4, 60), N(6, 2, 64, 1)])),
    otherCh: strip(applySlides([N(0, 8, 60), N(4, 2, 64, 1, B)])),
    after: strip(applySlides([N(0, 4, 60), N(4, 2, 64, 1)])), // starts exactly as the note ends: no bend
  };
});
check('mono: note bends +4 st at step 4 over 2 steps, slide note itself silent', JSON.stringify(rules.mono) === JSON.stringify([{ s: 0, p: 60, slides: [{ s: 4, l: 2, semi: 4 }] }]), JSON.stringify(rules.mono));
check('chord: both bend by the distance from the highest note (+3)', rules.chord.length === 2 && rules.chord.every(n => n.slides[0].semi === 3), JSON.stringify(rules.chord));
check('chain: second slide continues from the first', JSON.stringify(rules.chain[0].slides) === JSON.stringify([{ s: 4, l: 2, semi: 4 }, { s: 8, l: 4, semi: -5 }]), JSON.stringify(rules.chain));
check('lone slide note is silent and changes nothing', JSON.stringify(rules.lone) === JSON.stringify([{ s: 0, p: 60, slides: null }]), JSON.stringify(rules.lone));
check('slide on another channel does not bend this one', JSON.stringify(rules.otherCh) === JSON.stringify([{ s: 0, p: 60, slides: null }]), JSON.stringify(rules.otherCh));
check('slide starting as the note ends does not bend it', rules.after.length === 1 && !rules.after[0].slides, JSON.stringify(rules.after));

// 2. rendered audio: a sine C4 held 16 steps, slide note G4 at step 8 (1 step long) -> pitch goes 261.6 -> 392 Hz
const audio = await page.evaluate(async () => {
  const E = await import('/js/engine.js');
  const P = await import('/js/project.js');
  const pr = P.newProject();
  pr.bpm = 120; pr.reverbWet = 0;
  const ch = pr.channels[0];
  Object.assign(ch.inst, { wave: 'sine', wave2: 'none', a: 0.005, d: 0.1, s: 1, r: 0.05, echo: 0, reverb: 0, crush: 0, drive: 0, vibDepth: 0, pitchAmt: 0, arp: '', unison: 1, filter: 'none', tremDepth: 0 });
  const pat = pr.patterns[0];
  pat.bars = 1; pat.notes = { [ch.id]: [{ s: 0, l: 16, p: 60, v: 0.9 }, { s: 8, l: 1, p: 67, v: 0.9, sl: true }] };
  for (const c of pr.channels.slice(1)) delete pat.notes[c.id];
  const buf = await E.renderOffline(pr, 'pattern', pat.id);
  const d = buf.getChannelData(0), sr = buf.sampleRate, stepDur = 60 / 120 / 4;
  const freqAt = (t0, t1) => { // zero-crossing count
    let c = 0; const a = Math.floor((0.02 + t0) * sr), b = Math.floor((0.02 + t1) * sr);
    for (let i = a + 1; i < b; i++) if (d[i - 1] < 0 && d[i] >= 0) c++;
    return c / (t1 - t0);
  };
  return { before: freqAt(1 * stepDur, 7.5 * stepDur), after: freqAt(9.5 * stepDur, 15 * stepDur), mid: freqAt(8.3 * stepDur, 8.7 * stepDur) };
});
check('render: before the slide ~261.6 Hz', Math.abs(audio.before - 261.6) < 6, audio.before.toFixed(1));
check('render: after the slide ~392 Hz (G4)', Math.abs(audio.after - 392) < 8, audio.after.toFixed(1));
check('render: in between while gliding', audio.mid > audio.before + 20 && audio.mid < audio.after - 20, audio.mid.toFixed(1));

// 3. piano roll UI
await page.keyboard.press('Control+n'); await page.getByRole('button', { name: 'CREATE' }).click(); await page.waitForTimeout(300);
await page.click('.tab[data-tab=piano]');
const pr = page.locator('#pianoCanvas');
const box = await pr.boundingBox();
const at = (step, pitch) => page.evaluate(([s, p]) => { const v = mmViews.pianoRoll; return { x: v.xOf(s) + 4, y: v.yOf(p) + v.rowH / 2 }; }, [step, pitch]);
await page.evaluate(() => { mmViews.pianoRoll.lastLen = 16; mmViews.pianoRoll.sy = mmViews.pianoRoll.yOf(80) - mmViews.pianoRoll.rulerH + mmViews.pianoRoll.sy; mmViews.pianoRoll.redraw(); });
let p = await at(0, 72); await page.mouse.click(box.x + p.x, box.y + p.y); await page.waitForTimeout(100);
check('SLIDE off: new note is normal', await page.evaluate(() => !mmViews.pianoRoll.notes.at(-1).sl));
await page.click('#slideBtn'); await page.waitForTimeout(80);
check('SLIDE button turns on', await page.evaluate(() => document.querySelector('#slideBtn').classList.contains('on') && mmViews.pianoRoll.slideMode));
await page.evaluate(() => { mmViews.pianoRoll.lastLen = 2; });
p = await at(4, 76); await page.mouse.click(box.x + p.x, box.y + p.y); await page.waitForTimeout(100);
check('SLIDE on: new note is a slide note', await page.evaluate(() => mmViews.pianoRoll.notes.at(-1).sl === true));
await page.click('#slideBtn');
p = await at(10, 79); await page.mouse.click(box.x + p.x, box.y + p.y); await page.waitForTimeout(100);
const before = await page.evaluate(() => mmViews.pianoRoll.notes.map(n => !!n.sl).join(','));
p = await at(10, 79); await page.keyboard.down('Alt'); await page.mouse.click(box.x + p.x + 2, box.y + p.y); await page.keyboard.up('Alt'); await page.waitForTimeout(100);
const afterAlt = await page.evaluate(() => mmViews.pianoRoll.notes.map(n => ({ s: n.s, p: n.p, sl: !!n.sl })));
check('Alt+click makes a normal note a slide note (and does not move it)', before === 'false,true,false' && afterAlt[2].sl && afterAlt[2].s === 10 && afterAlt[2].p === 79, before + ' -> ' + JSON.stringify(afterAlt));
await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
check('Ctrl+Z undoes the Alt+click', await page.evaluate(() => mmViews.pianoRoll.notes.map(n => !!n.sl).join(',')) === 'false,true,false');
await page.keyboard.press('Control+y'); await page.waitForTimeout(100);
// events for playback
const ev = await page.evaluate(async () => { const E = await import('/js/engine.js'); return E.buildEvents(mmApp.project, 'pattern', mmApp.curPattern().id).events.filter(e => e.ch.id === mmApp.sel).map(e => ({ s: e.s, p: e.p, slides: e.slides })); });
check('playback events: one sounding note bending +4 then +3', ev.length === 1 && JSON.stringify(ev[0].slides) === JSON.stringify([{ s: 4, l: 2, semi: 4 }, { s: 10, l: 2, semi: 7 }]), JSON.stringify(ev));
// survives save/load
const round = await page.evaluate(async () => { const P = await import('/js/project.js'); const j = JSON.parse(JSON.stringify(mmApp.project)); const n = P.normalizeProject(j); return n.patterns[0].notes[mmApp.sel].map(x => !!x.sl).join(','); });
check('slide flag survives save/load', round === 'false,true,true', round);
// plays without errors
await page.keyboard.press('Space'); await page.waitForTimeout(1500); await page.keyboard.press('Space');
await page.evaluate(() => { mmViews.pianoRoll.sel.clear(); mmViews.pianoRoll.redraw(); });
await page.waitForTimeout(150);
await page.screenshot({ path: out + '/slide_notes.png', clip: { x: 700, y: 130, width: 820, height: 300 } });
await page.evaluate(s => import('/js/views.js').then(V => { document.body.className = ''; V.setCanvasSkin('default'); mmViews.pianoRoll.redraw(); }));
await page.waitForTimeout(150);
await page.screenshot({ path: out + '/slide_notes_pixel.png', clip: { x: 700, y: 130, width: 820, height: 300 } });

console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL OK');
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
