import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(900);
const S = () => page.evaluate(() => ({ ch: mmApp.project.channels.map(c => c.name).join(','), sel: mmApp.selChannel()?.name, pats: mmApp.project.patterns.length, pat: mmApp.curPattern().name, clips: mmApp.project.playlist.clips.length }));
// load battle demo through the API so we have patterns + clips
await page.evaluate(async () => { const P = await import('/js/project.js'); mmApp.project = P.normalizeProject(P.TEMPLATES[2].make()); });
await page.keyboard.press('Control+n'); await page.locator('#modalBox .li', { hasText: 'FINAL SHOWDOWN' }).click(); await page.getByRole('button', { name: 'CREATE' }).click(); await page.waitForTimeout(400);
// 1) remove a channel
await page.locator('#rack .row .chname', { hasText: 'GUITAR' }).click();
const notesBefore = await page.evaluate(() => mmApp.project.patterns.reduce((s, p) => s + Object.values(p.notes).reduce((a, n) => a + n.length, 0), 0));
console.log('start      ', JSON.stringify(await S()), 'notes', notesBefore);
await page.click('#remCh'); await page.waitForTimeout(150);
console.log('removed ch ', JSON.stringify(await S()), 'notes', await page.evaluate(() => mmApp.project.patterns.reduce((s, p) => s + Object.values(p.notes).reduce((a, n) => a + n.length, 0), 0)));
console.log('  status:', await page.evaluate(() => new Promise(r => setTimeout(() => r(document.querySelector('#status').textContent), 900))));
await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
console.log('ctrl+z     ', JSON.stringify(await S()), 'notes', await page.evaluate(() => mmApp.project.patterns.reduce((s, p) => s + Object.values(p.notes).reduce((a, n) => a + n.length, 0), 0)));
await page.keyboard.press('Control+y'); await page.waitForTimeout(150);
console.log('ctrl+y     ', JSON.stringify(await S()));
await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
// 2) remove a pattern that is used in the playlist
await page.selectOption('#patSel', { label: '3. Guitar' }).catch(async () => { const v = await page.evaluate(() => mmApp.project.patterns.find(p => p.name === 'Guitar').id); await page.selectOption('#patSel', v); });
await page.waitForTimeout(150);
console.log('pattern sel', JSON.stringify(await S()));
await page.click('#patDel'); await page.waitForTimeout(150);
console.log('removed pat', JSON.stringify(await S()));
await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
console.log('ctrl+z     ', JSON.stringify(await S()));
// 3) last pattern can't be removed
await page.evaluate(() => { window.__keep = JSON.stringify(mmApp.project); mmApp.project.patterns = mmApp.project.patterns.slice(0, 1); mmApp.patId = mmApp.project.patterns[0].id; mmApp.changed('pattern'); });
console.log('one pattern -> REMOVE disabled:', await page.$eval('#patDel', b => b.disabled));
await page.evaluate(() => { mmApp.project = JSON.parse(window.__keep); mmApp.changed('all'); });
// 4) piano roll scroll bars with a 16-bar pattern
await page.evaluate(() => { const p = mmApp.project.patterns.find(p => p.name === 'Lead A'); p.bars = 16; mmApp.setPattern(p.id); mmApp.showTab('piano'); });
await page.locator('#rack .row .chname').first().click(); await page.waitForTimeout(250);
const box = await page.locator('#pianoCanvas').boundingBox();
const pr = () => page.evaluate(() => { const v = window.__pr; return null; });
const geo = await page.evaluate(() => { const c = document.querySelector('#pianoCanvas'); return { W: c.clientWidth, H: c.clientHeight }; });
const sx0 = await page.evaluate(() => window.mmPiano?.sx);
await page.screenshot({ path: out + '/95-scroll-before.png' });
// drag the horizontal thumb from the left of the bar to the middle
const hy = box.y + geo.H - 6;
await page.mouse.move(box.x + 70, hy); await page.mouse.down(); await page.mouse.move(box.x + geo.W * 0.55, hy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200);
await page.screenshot({ path: out + '/96-scroll-dragged.png' });
// click far right of the track = jump to the end
await page.mouse.click(box.x + geo.W - 20, hy); await page.waitForTimeout(200);
await page.screenshot({ path: out + '/97-scroll-end.png' });
// vertical bar: click near the bottom
await page.mouse.click(box.x + geo.W - 6, box.y + 300); await page.waitForTimeout(150);
// middle-button pan back left
await page.mouse.move(box.x + 300, box.y + 200); await page.mouse.down({ button: 'middle' }); await page.mouse.move(box.x + 700, box.y + 200, { steps: 6 }); await page.mouse.up({ button: 'middle' });
await page.waitForTimeout(150);
// adding a note still works after scrolling (and no note added by scrollbar clicks)
const nBefore = await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].length);
await page.mouse.click(box.x + 400, box.y + 120); await page.waitForTimeout(100);
console.log('notes: before click', nBefore, 'after click', await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].length), '(scrollbar clicks added none)');
// 5) rack header with 16 bars
await page.screenshot({ path: out + '/98-rack-header.png', clip: { x: 0, y: 140, width: 720, height: 60 } });
const hdr = await page.evaluate(() => { const h = document.querySelector('#rackPanel .phead').getBoundingClientRect(), a = document.querySelector('#addCh').getBoundingClientRect(), r = document.querySelector('#remCh').getBoundingClientRect(), p = document.querySelector('#barPager'); return { headerRight: Math.round(h.right), addRight: Math.round(a.right), remRight: Math.round(r.right), pagerScrolls: p.scrollWidth > p.clientWidth, pagerButtons: p.querySelectorAll('button').length }; });
console.log('rack header:', JSON.stringify(hdr));
// 6) playlist scroll bar
await page.evaluate(() => mmApp.showTab('playlist')); await page.waitForTimeout(200);
const pb = await page.locator('#playlistCanvas').boundingBox();
await page.mouse.click(pb.x + pb.width - 30, pb.y + pb.height - 6); await page.waitForTimeout(200);
await page.screenshot({ path: out + '/99-playlist-scroll.png' });
console.log('playlist after clicking the far right of its scroll bar: sx =', await page.evaluate(() => Math.round(mmViews.playlist.sx)), 'of max', await page.evaluate(() => { const p = mmViews.playlist; return Math.round(p.contentBars() * p.bw - p.viewW); }));
console.log('clips unchanged by scroll-bar clicks:', await page.evaluate(() => mmApp.project.playlist.clips.length));
await page.evaluate(() => mmApp.showTab('piano'));
await page.hover('#barPager'); await page.mouse.wheel(0, 300); await page.waitForTimeout(200);
console.log('bar pager scrolled by wheel:', await page.$eval('#barPager', p => p.scrollLeft > 0));
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
