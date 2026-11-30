import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage();
await page.goto(url); await page.waitForTimeout(800);
const r = await page.evaluate(async () => {
  const E = await import('/js/engine.js'); const P = await import('/js/project.js');
  const out = {};
  for (const bypass of [false, true]) {
    const sr = 22050, off = new OfflineAudioContext(2, sr, sr);
    const eng = new E.Engine(off); await eng.init();
    if (bypass) { eng.master.disconnect(); eng.master.connect(eng.out); }
    const pr = P.blankProject('t'); const ch = P.addChannel(pr, 'Sample Saw Lead');
    eng.syncChannels(pr);
    eng.scheduleNote(ch, 73, 0.02, 0.8, 0.8);
    const b = await off.startRendering(); const d = b.getChannelData(0);
    const env = []; for (let t = 0.02; t < 0.5; t += 0.03) { let m = 0; for (let i = Math.floor(t * sr); i < Math.floor((t + 0.03) * sr); i++) m = Math.max(m, Math.abs(d[i])); env.push(m); }
    const mx = Math.max(...env); out[bypass ? 'noComp' : 'withComp'] = env.map(v => (20 * Math.log10(v / mx)).toFixed(1)).join(' ');
  }
  return out;
});
console.log(r);
await browser.close();
