// CHANGE INST (move/copy notes to another channel), skinned scroll bars, Black Aero play/stop colours.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim() + '&nowelcome=1';
const out = '/tmp/mmshots'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(900);
await page.keyboard.press('Control+n'); await page.locator('#modalBox .li', { hasText: 'FINAL SHOWDOWN' }).click(); await page.getByRole('button', { name: 'CREATE' }).click(); await page.waitForTimeout(400);
await page.locator('.tab[data-tab=piano]').click().catch(() => {});
const count = () => page.evaluate(() => { const p = mmApp.curPattern(); return Object.fromEntries(mmApp.project.channels.map(c => [c.name, (p.notes[c.id] || []).length])); });
const src = await page.evaluate(() => { const p = mmApp.curPattern(); return mmApp.project.channels.find(c => (p.notes[c.id] || []).length).name; });
await page.locator('#rack .row .chname', { hasText: src.toUpperCase() }).first().click(); await page.waitForTimeout(150);
const before = await count();
const target = Object.keys(before).find(n => n !== src);
console.log('pattern', await page.evaluate(() => mmApp.curPattern().name), 'src', src, 'target', target, JSON.stringify(before));
// open the menu, screenshot it
await page.click('#sendNotes'); await page.waitForTimeout(150);
console.log('menu items', await page.locator('#dropdown .chitem').count(), '| header:', await page.locator('#dropdown .hdr').textContent());
await page.screenshot({ path: out + '/sendnotes_menu.png' });
// move all
await page.locator('#dropdown .chitem', { hasText: target.toUpperCase() }).locator('.chn').click(); await page.waitForTimeout(150);
const moved = await count();
console.log('moved     ', JSON.stringify(moved), 'sel now', await page.evaluate(() => mmApp.selChannel().name), 'selected notes', await page.evaluate(() => mmViews.pianoRoll.sel.size));
console.log('  status:', await page.locator('#status').textContent());
const ok1 = moved[src] === 0 && moved[target] >= before[target] && moved[target] <= before[target] + before[src];
await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
const undone = await count();
console.log('ctrl+z    ', JSON.stringify(undone), 'sel', await page.evaluate(() => mmApp.selChannel().name));
const ok2 = JSON.stringify(undone) === JSON.stringify(before);
// copy only two selected notes
await page.evaluate(() => { const n = mmViews.pianoRoll.notes; mmViews.pianoRoll.sel = new Set(n.slice(0, 2)); });
await page.click('#sendNotes'); await page.waitForTimeout(100);
await page.locator('#dropdown .chitem', { hasText: target.toUpperCase() }).locator('.copy').click(); await page.waitForTimeout(150);
const copied = await count();
console.log('copy 2    ', JSON.stringify(copied));
const ok3 = copied[src] === before[src] && copied[target] - before[target] <= 2 && copied[target] - before[target] >= 0;
// the menu toggles closed on a second click
await page.click('#sendNotes'); await page.waitForTimeout(80); await page.click('#sendNotes'); await page.waitForTimeout(80);
const ok4 = await page.evaluate(() => document.querySelector('#dropdown').classList.contains('hidden'));
console.log('toggle closes', ok4);
// scroll bars + buttons per skin
for (const skin of ['aero-pixel', 'default', 'aero', 'aero-green', 'aero-blue']) {
  await page.evaluate(s => { document.body.className = s === 'default' ? '' : 'aero' + (s === 'aero' ? '' : ' ' + s); return import('/js/views.js').then(V => { V.setCanvasSkin(s); mmViews.pianoRoll.redraw(); mmViews.playlist.redraw(); }); }, skin);
  await page.waitForTimeout(120);
  const pager = await page.evaluate(() => { const st = getComputedStyle(document.querySelector('#barPager'), '::-webkit-scrollbar-thumb'); return st.backgroundImage.slice(0, 60) + ' / ' + st.borderTopColor; });
  console.log(skin.padEnd(11), 'pager thumb:', pager);
  await page.screenshot({ path: `${out}/sb_${skin}.png` });
}
// Play: NOT green on hover, green while pressed and while playing, in every skin
const isGreen = bg => /111, 214, 60|76, 255, 106/.test(bg);
const bgOf = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector('#playBtn')); return c.backgroundImage + ' ' + c.backgroundColor; });
let playOk = true;
for (const skin of ['aero-pixel', 'aero', 'aero-green', 'aero-blue', 'aero-lime', 'aero-purple', 'aero-crimson', 'default']) {
  await page.evaluate(s => { document.body.className = s === 'default' ? '' : 'aero' + (s === 'aero' ? '' : ' ' + s); }, skin);
  const pb = await page.locator('#playBtn').boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.waitForTimeout(80);
  const hov = await bgOf();
  await page.mouse.down(); await page.waitForTimeout(80);
  const held = await bgOf();
  await page.evaluate(() => document.querySelector('#playBtn').dispatchEvent(new PointerEvent('pointerup'))); // release without clicking
  await page.mouse.move(5, 5); await page.mouse.up(); await page.waitForTimeout(60);
  await page.evaluate(() => document.querySelector('#playBtn').classList.add('on'));
  const playing = await bgOf();
  await page.evaluate(() => document.querySelector('#playBtn').classList.remove('on'));
  const ok = !isGreen(hov) && isGreen(held) && isGreen(playing);
  console.log(skin.padEnd(11), 'play hover green', isGreen(hov), '| held green', isGreen(held), '| playing green', isGreen(playing), ok ? 'ok' : 'FAIL');
  if (skin === 'aero-pixel') await page.screenshot({ path: out + '/play_hover_check.png', clip: { x: 0, y: 50, width: 400, height: 50 } });
  playOk = playOk && ok;
}
await page.mouse.move(5, 5);
await page.evaluate(() => { document.body.className = 'aero aero-pixel'; });
const stopBox = await page.locator('#stopBtn').boundingBox();
await page.mouse.move(stopBox.x + stopBox.width / 2, stopBox.y + stopBox.height / 2); await page.mouse.down(); await page.waitForTimeout(100);
const stopBg = await page.evaluate(() => getComputedStyle(document.querySelector('#stopBtn')).backgroundImage);
await page.locator('#transport, #topbar, header').first().screenshot({ path: out + '/stop_pressed.png' }).catch(() => page.screenshot({ path: out + '/stop_pressed.png', clip: { x: 0, y: 0, width: 760, height: 120 } }));
await page.mouse.up(); await page.waitForTimeout(100);
const stopAfter = await page.evaluate(() => getComputedStyle(document.querySelector('#stopBtn')).backgroundImage);
const green = playOk, red = /255, 74, 58/.test(stopBg), back = !/255, 74, 58/.test(stopAfter);
console.log('play rules', green, '| stop pressed red', red, '| stop released normal', back);
const all = ok1 && ok2 && ok3 && ok4 && green && red && back;
console.log(all ? 'ALL OK' : 'SOMETHING FAILED', [ok1, ok2, ok3, ok4, green, red, back].join(','));
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
