// Skin list order/names, light green skin, horizontal scroll-thumb gradient, Stop red while held, About link, CHANGE INSTRUMENT label.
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

check('button label', (await page.textContent('#sendNotes')).startsWith('CHANGE INSTRUMENT'));

// Preferences: order + names, pick light green, OK
await page.keyboard.press('Control+,'); await page.waitForTimeout(300);
const names = await page.$$eval('.skincard .skinname', els => els.map(e => e.textContent));
console.log('skins:', names.join(' | '));
check('pixel renamed and last', names[names.length - 1] === 'PIXEL' && !names.some(n => n.includes('CLASSIC')));
check('light green listed', names.includes('FRUTIGER AERO LIGHT GREEN'));
check('purple and crimson listed', names.includes('FRUTIGER AERO LIGHT PURPLE') && names.includes('FRUTIGER AERO CRIMSON') && names.length === 8);
await page.locator('.skincard', { hasText: 'LIGHT GREEN' }).click(); await page.waitForTimeout(200);
await page.screenshot({ path: out + '/prefs_lime.png' });
await page.getByRole('button', { name: 'OK', exact: true }).click(); await page.waitForTimeout(300);
const saved = JSON.parse(fs.readFileSync('/tmp/mmrun/settings.json', 'utf8'));
check('light green saved', saved.skin === 'aero-lime' && await page.evaluate(() => document.body.className.includes('aero-lime')), JSON.stringify(saved));

// a long pattern so the piano roll and bar pager both scroll sideways
await page.keyboard.press('Control+n'); await page.locator('#modalBox .li', { hasText: 'FINAL SHOWDOWN' }).click(); await page.getByRole('button', { name: 'CREATE' }).click(); await page.waitForTimeout(400);
await page.click('.tab[data-tab=piano]');
await page.evaluate(() => { mmApp.curPattern().bars = 16; mmApp.changed('pattern'); mmViews.pianoRoll.zx = 60; mmViews.pianoRoll.redraw(); });
await page.waitForTimeout(300);
await page.screenshot({ path: out + '/lime_full.png' });

// horizontal canvas thumb: sample a column through the middle of the piano roll's horizontal thumb
for (const skin of ['aero-lime', 'aero-pixel', 'aero', 'aero-green', 'aero-blue', 'aero-purple', 'aero-crimson']) {
  await page.evaluate(s => import('/js/views.js').then(V => { document.body.className = 'aero' + (s === 'aero' ? '' : ' ' + s); V.setCanvasSkin(s); mmViews.pianoRoll.redraw(); }), skin);
  await page.waitForTimeout(150);
  const col = await page.evaluate(() => {
    const pr = mmViews.pianoRoll, b = pr.hBar(), t = pr.thumbOf('h', b), c = pr.c, dpr = devicePixelRatio || 1;
    const x = Math.round((b.x + t.start + t.len / 2) * dpr), g = c.getContext('2d');
    const px = yy => [...g.getImageData(x, Math.round(yy * dpr), 1, 1).data].slice(0, 3);
    const lum = p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
    const top = px(b.y + 3), bot = px(b.y + b.h - 3);
    // vertical bar for comparison: left vs right
    const v = pr.vBar(), vt = pr.thumbOf('v', v), yy = Math.round((v.y + vt.start + vt.len / 2) * dpr);
    const vl = [...g.getImageData(Math.round((v.x + 3) * dpr), yy, 1, 1).data].slice(0, 3), vr = [...g.getImageData(Math.round((v.x + v.w - 3) * dpr), yy, 1, 1).data].slice(0, 3);
    return { top, bot, topL: lum(top), botL: lum(bot), vl, vr };
  });
  check(`${skin} horizontal thumb lighter on top`, col.topL > col.botL + 4, JSON.stringify(col));
  const pager = await page.evaluate(() => getComputedStyle(document.querySelector('#barPager'), '::-webkit-scrollbar-thumb').backgroundImage);
  check(`${skin} bar pager thumb top-to-bottom`, pager.startsWith('linear-gradient(rgb') || pager.includes('180deg'), pager.slice(0, 70));
  await page.screenshot({ path: `${out}/hbar_${skin}.png`, clip: { x: 700, y: 780, width: 820, height: 120 } });
}

// Stop button red while the mouse is held, every skin
for (const skin of ['aero-pixel', 'aero', 'aero-green', 'aero-blue', 'aero-lime', 'aero-purple', 'aero-crimson', 'default']) {
  await page.evaluate(s => { document.body.className = s === 'default' ? '' : 'aero' + (s === 'aero' ? '' : ' ' + s); }, skin);
  const b = await page.locator('#stopBtn').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(80);
  const st = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#stopBtn')); return c.backgroundImage + ' ' + c.backgroundColor; });
  if (skin === 'aero') await page.screenshot({ path: out + '/stop_orange.png', clip: { x: 0, y: 50, width: 400, height: 50 } });
  await page.mouse.up(); await page.waitForTimeout(60);
  const after = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#stopBtn')); return c.backgroundImage + ' ' + c.backgroundColor; });
  const redNow = /255, 74, 58|255, 42, 42|rgb\(2[0-9][0-9], [4-7][0-9], [0-9]{1,2}\)/.test(st);
  check(`${skin} stop red while held`, redNow && st !== after, st.slice(0, 80));
}

// About dialog
await page.evaluate(() => { document.body.className = 'aero aero-pixel'; });
await page.click('.menu[data-menu=help]'); await page.locator('#dropdown .item', { hasText: 'ABOUT' }).click(); await page.waitForTimeout(300);
const about = await page.textContent('#modalBox');
console.log('about:', about.replace(/\s+/g, ' ').slice(0, 160));
check('about text', about.includes('An open-source music maker') && about.includes('Supports FL sound fonts') && about.includes('Created by: Bubberiffic') && !about.includes('small chiptune'));
const href = await page.getAttribute('#modalBox a.extlink', 'href');
check('about link href', href === 'https://www.youtube.com/@bubberiffic', href);
await page.screenshot({ path: out + '/about.png' });
const pages = browser.contexts()[0].pages().length;
await page.click('#modalBox a.extlink'); await page.waitForTimeout(500);
const log = fs.readFileSync('/tmp/mmrun/log.txt', 'utf8');
check('link opens default browser via server', log.includes('OPEN-LINK https://www.youtube.com/@bubberiffic') && browser.contexts()[0].pages().length === pages);
const bad = await page.evaluate(() => fetch('/api/link?to=https://evil.example', { method: 'POST', headers: { 'X-MM-Token': sessionStorage.getItem('mmToken') } }).then(r => r.status));
check('other links refused', bad === 400, bad);

// Pixel skin: Play is green while playing
await page.evaluate(() => { document.body.className = ''; document.querySelector('#playBtn').classList.add('on'); });
const pixPlay = await page.evaluate(() => getComputedStyle(document.querySelector('#playBtn')).backgroundColor);
check('pixel play green while playing', pixPlay === 'rgb(76, 255, 106)', pixPlay);
await page.evaluate(() => document.querySelector('#playBtn').classList.remove('on'));

console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL OK');
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
await browser.close();
