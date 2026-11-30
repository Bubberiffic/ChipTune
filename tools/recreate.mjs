// Re-plays the phrase from Instrument_Sample.mp3 with the "Sample Pulse Lead" preset and writes a WAV.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage();
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto(url); await page.waitForTimeout(800);
const b64 = await page.evaluate(async () => {
  const E = await import('/js/engine.js'); const P = await import('/js/project.js');
  const pr = P.blankProject('recreation'); pr.bpm = 112.4; pr.reverbWet = 0;
  const ch = P.addChannel(pr, 'Sample Pulse Lead'); const pat = P.addPattern(pr, 'phrase', 3);
  const L = 0.8, S = 0.165, sh = 1.12;
  pat.notes[ch.id] = [[64,0,sh,L],[64,2,sh,S],[68,4,sh,L],[68,6,sh,S],[66,8,7.08,L],[63,16,sh,L],[63,18,sh,S],[66,20,sh,L],[66,22,sh,S],[64,24,7.0,L]]
    .map(([p, s, l, v]) => ({ s, l, p, v }));
  const buf = await E.renderOffline(pr, 'pattern', pat.id, 44100);
  const { blob } = E.encodeWav(buf);
  const ab = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < ab.length; i += 32768) s += String.fromCharCode(...ab.subarray(i, i + 32768));
  return btoa(s);
});
fs.writeFileSync('/tmp/sa/recreation.wav', Buffer.from(b64, 'base64'));
console.log('wrote recreation.wav');
await browser.close();
