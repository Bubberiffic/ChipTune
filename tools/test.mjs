import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';

const url = fs.readFileSync('/tmp/mmrun/url.txt', 'utf8').trim();
const out = '/tmp/mmshots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1520, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(url);
await page.waitForTimeout(1500);
await page.screenshot({ path: out + '/01-welcome.png' });

// Load the battle demo
await page.getByText('DEMO: FINAL SHOWDOWN').click();
await page.waitForTimeout(500);
await page.screenshot({ path: out + '/02-showdown-playlist.png' });
await page.keyboard.press('Space');
await page.waitForTimeout(2500);
const st = await page.evaluate(() => ({ playing: mmApp.transport.playing, pos: mmApp.transport.position(), voices: mmApp.engine.voices.size, ctx: mmApp.ctx.state }));
console.log('playing state', JSON.stringify(st));
await page.screenshot({ path: out + '/03-playing.png' });
await page.keyboard.press('Space');

// piano roll with lead pattern
await page.evaluate(() => { const p = mmApp.project.patterns.find(p => p.name === 'Lead A'); mmApp.setPattern(p.id); mmApp.sel = mmApp.project.channels[0].id; });
await page.click('.tab[data-tab=piano]');
await page.click('#rack .row .chname');
await page.waitForTimeout(300);
await page.screenshot({ path: out + '/04-pianoroll.png' });

// add a note by clicking in the piano roll
const before = await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].length);
const box = await page.locator('#pianoCanvas').boundingBox();
await page.mouse.click(box.x + 400, box.y + 200);
const after = await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].length);
console.log('notes before/after click', before, after);
await page.keyboard.press('Control+z');
console.log('after undo', await page.evaluate(() => mmApp.curPattern().notes[mmApp.sel].length));

// Save As
await page.keyboard.press('Control+Shift+S');
await page.waitForTimeout(200);
await page.fill('#modalBox input[type=text]', 'Test Song');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
console.log('status after save:', await page.textContent('#status'));
console.log('files', fs.readdirSync('/tmp/mmrun/Projects'));

// Export WAV
await page.keyboard.press('Control+e');
await page.waitForTimeout(200);
await page.screenshot({ path: out + '/05-export.png' });
await page.getByRole('button', { name: 'RENDER', exact: true }).click();
await page.waitForFunction(() => document.querySelector('#modalBox').textContent.includes('Saved:') || document.querySelector('#modalBox').textContent.includes('failed'), null, { timeout: 120000 });
console.log('export msg:', await page.textContent('#modalBox p:last-of-type'));
await page.keyboard.press('Escape');

// Lonely throne via new dialog
await page.evaluate(() => { mmApp.dirty = false; });
await page.keyboard.press('Control+n');
await page.waitForTimeout(200);
await page.getByText('LONELY THRONE', { exact: true }).click();
await page.getByRole('button', { name: 'CREATE', exact: true }).click();
await page.waitForTimeout(400);
await page.click('#rack .row .chname');
await page.waitForTimeout(300);
await page.screenshot({ path: out + '/06-lonely.png' });

// Add channel browser
await page.click('#addCh');
await page.waitForTimeout(200);
await page.screenshot({ path: out + '/07-presets.png' });
await page.locator('.folder', { hasText: 'BATTLE KING' }).click();
await page.getByText('CRUNCH GUITAR', { exact: true }).dblclick();
await page.waitForTimeout(300);
await page.evaluate(() => mmApp.showTab('piano'));
await page.screenshot({ path: out + '/08-added.png' });

// Wave draw instrument
await page.getByRole('button', { name: 'WAVE', exact: true }).first().click();
await page.waitForTimeout(300);
await page.screenshot({ path: out + '/09-wave.png', fullPage: true });

// Open dialog
await page.evaluate(() => { mmApp.dirty = false; });
await page.keyboard.press('Control+o');
await page.waitForTimeout(400);
await page.screenshot({ path: out + '/10-open.png' });
await page.locator('.list .li').first().dblclick();
await page.waitForTimeout(500);
console.log('opened project', await page.evaluate(() => [mmApp.fileName, mmApp.project.channels.length, mmApp.project.patterns.length]));

// step sequencer test on a fresh project
await page.evaluate(() => { mmApp.dirty = false; });
await page.keyboard.press('Control+n');
await page.getByRole('button', { name: 'CREATE', exact: true }).click();
await page.waitForTimeout(300);
const steps = page.locator('#rack .row').nth(2).locator('.step');
for (const i of [0, 4, 8, 12]) await steps.nth(i).click();
console.log('kick notes', await page.evaluate(() => mmApp.curPattern().notes[mmApp.project.channels[2].id].map(n => n.s).join(',')));
await page.screenshot({ path: out + '/11-steps.png' });

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
