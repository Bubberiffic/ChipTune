import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage();
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto(url); await page.waitForTimeout(800);
const jobs = [['Sample Slide Lead', 66, 6], ['Sample Saw Lead', 73, 6], ['Sample Pluck', 50, 16], ['Sample Triangle Bass', 45, 6], ['Sample Tick Arp', 71, 6], ['Sample Chord Stab', 61, 1]];
for (const [name, pitch, len] of jobs) {
  const data = await page.evaluate(async ([name, pitch, len]) => {
    const E = await import('/js/engine.js'); const P = await import('/js/project.js');
    const pr = P.blankProject('t'); pr.bpm = 113; pr.reverbWet = 0;
    const ch = P.addChannel(pr, name); const pat = P.addPattern(pr, 'x', 1);
    pat.notes[ch.id] = [{ s: 0, l: len, p: pitch, v: 0.8 }];
    const buf = await E.renderOffline(pr, 'pattern', pat.id, 22050);
    return Array.from(buf.getChannelData(0).slice(0, 22050 * 2.5));
  }, [name, pitch, len]);
  const f = new Float32Array(data);
  fs.writeFileSync(`/tmp/sa/r_${name.replace(/ /g, '_')}.f32`, Buffer.from(f.buffer));
}
console.log('rendered');
await browser.close();
