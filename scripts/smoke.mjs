// Click-through check in a real browser. Start the app first:
//   CAIRN_MEMORY=1 CAIRN_DEMO=1 npm run dev        then:   node scripts/smoke.mjs
// It walks first start, saving, filing, search, import, themes, phone size and an ended session, and saves pictures to shots/.
import puppeteer from 'puppeteer-core';
import { writeFileSync, mkdirSync } from 'node:fs';

const URL_ = process.env.CAIRN_URL ?? 'http://localhost:5173';
const SECRET = 'dev-secret-dev-secret', PW = 'correct horse battery';
mkdirSync('shots', { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const problems = [];
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });

let step = 0;
const shot = async (name) => { await new Promise((r) => setTimeout(r, 350)); await page.screenshot({ path: `shots/${String(++step).padStart(2, '0')}-${name}.png` }); };
const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const count = (sel) => page.$$eval(sel, (e) => e.length);
const waitText = (t, timeout = 8000) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout }, t);
const clickText = async (sel, t) => { const h = await page.evaluateHandle((s, x) => [...document.querySelectorAll(s)].find((e) => e.textContent.trim().startsWith(x)), sel, t); if (!h.asElement()) throw new Error(`no ${sel} starting with "${t}"`); await h.asElement().click(); };
const fill = async (target, value) => { const h = typeof target === 'string' ? await page.$(target) : target; await h.focus(); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace'); await h.type(value); };
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };
const save = async (url) => { await fill('#omnibox', url); await page.keyboard.press('Enter'); await waitText(url.includes('.pdf') ? 'saved as a bookmark' : 'Saved to Inbox'); };

process.on('uncaughtException', async (e) => { console.log('STOPPED:', e.message.split('\n')[0]); try { console.log(JSON.stringify((await page.evaluate(() => document.body.innerText)).slice(0, 600))); await page.screenshot({ path: 'shots/fail.png' }); } catch {} await browser.close(); process.exit(1); });
await page.goto(URL_, { waitUntil: 'networkidle0' });
await waitText('First start');
await shot('first-start');
const inputs = await page.$$('.gate input');
await inputs[0].type('wrong-key'); await inputs[1].type(PW); await inputs[2].type(PW);
await page.click('.gate button.primary');
await waitText("doesn't match CAIRN_SECRET");
check(true, 'first start refuses a wrong setup key, in plain words');
await fill(inputs[0], SECRET);
await page.click('.gate button.primary');
await waitText('Your Inbox is empty');
check(true, 'first start sets the password and opens the app');
await shot('empty-inbox');

await save('hvacschool.com/heat-pump-defrost');
await save('https://gohunt.com/idaho-spring-bear');
await save('https://example.com/install-manual.pdf');
await fill('#omnibox', 'https://www.hvacschool.com/heat-pump-defrost/?utm_source=newsletter'); await page.keyboard.press('Enter');
await waitText('Already saved');
check(await count('.item') === 3, 'three saves, and the same page saved again did not double');
check((await text('.item .title')).includes('Install manual') || (await count('.item')) === 3, 'rows show');
// Site icons come through Cairn's own icon finder (the dev server hands out stand-ins: see server/dev.ts).
await page.waitForFunction(() => { const i = [...document.querySelectorAll('.thumb-site img')]; return i.length === 2 && i.every((x) => x.complete && x.naturalWidth === 128) && [...document.querySelectorAll('.thumb span')].some((x) => x.textContent === 'E'); }, { timeout: 15000 });
const icons = await page.$$eval('.item', (rows) => rows.map((r) => r.querySelector('.thumb img')?.getAttribute('src') ?? r.querySelector('.thumb span')?.textContent));
check(icons.includes('/api/icon?host=hvacschool.com') && icons.includes('/api/icon?host=gohunt.com') && icons.includes('E'), `site icons: the site's own big icon, one from the icon lookup, and a letter when there is none (saw ${icons.join(', ')})`);
check((await page.$$eval('.item .title', (t) => t.map((x) => x.textContent))).includes('example.com/install-manual.pdf'), 'a page with no title is named by its site, not the whole address');

// Rename from the right-click menu.
await (await page.evaluateHandle(() => [...document.querySelectorAll('.item')].find((e) => e.textContent.includes('install-manual')))).asElement().click({ button: 'right' });
await clickText('.menu button', 'Rename');
await page.waitForSelector('.dialog.narrow input');
await fill('.dialog.narrow input', 'Install manual');
await page.keyboard.press('Enter');
await page.waitForFunction(() => [...document.querySelectorAll('.item .title')].some((t) => t.textContent === 'Install manual'));
check(true, 'renamed a bookmark from the right-click menu');

// My order: pick it for this list, move with the menu, then by dragging; it survives a reload.
const titles = () => page.$$eval('.item .title', (t) => t.map((x) => x.textContent));
await page.select('.list-head .sort', 'custom');
await waitText('Drag to rearrange');
const start = await titles();
await (await page.$$('.item'))[2].click({ button: 'right' });
await clickText('.menu button', 'Move to top');
await page.waitForFunction((want) => document.querySelector('.item .title')?.textContent === want, {}, start[2]);
check(true, `My order: "Move to top" put "${start[2]}" first`);
{
  const rows = await page.$$('.item');
  const a = await rows[0].boundingBox(), c = await rows[2].boundingBox();
  // Chrome's test hooks for dragging: pick the row up, hold it over the lower half of the third row, let go.
  await page.setDragInterception(true);
  const from = { x: a.x + 200, y: a.y + a.height / 2 }, to = { x: c.x + 210, y: c.y + c.height - 6 };
  const data = await page.mouse.drag(from, to);
  await page.mouse.dragEnter(to, data);
  await page.mouse.dragOver(to, data);
  await new Promise((r) => setTimeout(r, 200));
  const marked = await page.$$eval('.item.drop-after, .item.drop-before', (e) => e.length);
  await shot('my-order-dragging');
  await page.mouse.drop(to, data);
  await page.mouse.up();
  await page.setDragInterception(false);
  const want = [start[0], start[1], start[2]];
  await page.waitForFunction((w) => JSON.stringify([...document.querySelectorAll('.item .title')].map((t) => t.textContent)) === JSON.stringify(w), { timeout: 5000 }, want);
  check(marked === 1, 'My order: a line shows where the dragged bookmark will land');
  check(true, 'My order: dragging the first bookmark below the third rearranged the list');
}
await new Promise((r) => setTimeout(r, 400));
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForSelector('.item');
check(JSON.stringify(await titles()) === JSON.stringify([start[0], start[1], start[2]]) && await page.$eval('.list-head .sort', (s) => s.value) === 'custom', 'My order is still there after a reload');
await page.select('.list-head .sort', 'saved');
await shot('inbox');

// Open one, tag it, file it.
await clickText('.item .title', 'Heat pump defrost');
await page.waitForSelector('.panel');
await page.type('.tags-edit input', 'hvac,');
await page.type('.tags-edit input', 'heat pump');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelectorAll('.panel .chip').length === 2);
check(true, 'two tags added in the details panel');
await page.click('.side .section .iconbtn');
await page.waitForSelector('.dialog.narrow input');
await page.type('.dialog.narrow input', 'Work');
await page.keyboard.press('Enter');
await waitText('This collection is empty');
check(true, 'new collection made and opened');
location: {
  await clickText('.side .navbtn', 'Inbox');
  await page.waitForFunction(() => document.querySelector('.list-head h1')?.textContent === 'Inbox' && document.querySelectorAll('.item').length === 3);
  await page.waitForSelector('.panel select'); // the details panel stays open while you move around
  const sel = await page.$('.panel select');
  const value = await page.$eval('.panel select', (s) => [...s.options].find((o) => o.textContent.trim() === 'Work').value);
  await sel.select(value);
  await page.waitForFunction(() => [...document.querySelectorAll('.side .navrow .count')].some((c) => c.textContent === '1'));
  check(true, 'bookmark filed into the collection (count shows 1)');
}
await page.click('.panel .segmented button:nth-child(2)');
await page.waitForFunction(() => [...document.querySelectorAll('.side .navbtn')].find((b) => b.textContent.startsWith('Later'))?.textContent.includes('1'));
check(true, 'moved to Later');
await shot('details-panel');
await page.keyboard.press('Escape');

// Search by a word that is only in the article text.
await page.click('#omnibox'); await page.type('#omnibox', 'reversing valve');
await page.waitForFunction(() => document.querySelectorAll('.item').length === 2, { timeout: 8000 });
check(true, 'search finds words that are only inside the article text (2 articles, not the PDF)');
await shot('search');
await page.click('.omni .iconbtn');

// Import a Raindrop file.
const csv = 'id,title,note,excerpt,url,folder,tags,created,cover,highlights,favorite\n'
  + Array.from({ length: 230 }, (_, i) => `${i},"Bookmark ${i}, with a comma",,,https://site${i % 12}.example.com/page-${i},${['Work / HVAC', 'Outdoors / Hunting', 'Home server', 'Unsorted'][i % 4]},"t${i % 5}, imported",2025-0${(i % 9) + 1}-10T10:00:00.000Z,,${i === 3 ? '"Highlight:Keep the coil clean\nNote:worth remembering"' : ''},${i % 20 === 0}`).join('\n');
writeFileSync('shots/raindrop-sample.csv', csv);
await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
await page.waitForSelector('.dialog.settings');
await shot('settings-look');
await clickText('.settings nav .navbtn', 'Import');
const file = await page.$('.settings input[type=file]');
await file.uploadFile('shots/raindrop-sample.csv');
await waitText('230 bookmarks in 3 folders');
await shot('settings-import-ready');
await clickText('.settings .btn.primary', 'Import 230');
await waitText('Added 230', 60000);
check(true, 'import: 230 added');
await (await page.$('.settings input[type=file]')).uploadFile('shots/raindrop-sample.csv');
await waitText('230 bookmarks in 3 folders');
await clickText('.settings .btn.primary', 'Import 230');
await waitText('Skipped 230', 60000);
check(true, 'import again: nothing doubled (230 skipped)');
await shot('settings-import-done');

// Theme.
await clickText('.settings nav .navbtn', 'Look');
await clickText('.themecard', 'Powder');
check(await page.evaluate(() => document.documentElement.dataset.mode) === 'light', 'picking a light theme switches the whole app');
await shot('theme-powder');
await clickText('.themecard', 'Spruce');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.scrim'));
check(true, 'Escape closes Settings');

await clickText('.side .navbtn', 'All bookmarks');
await page.waitForFunction(() => document.querySelectorAll('.item').length >= 100);
check((await text('.list-head .muted')) === '233 bookmarks', `All bookmarks counts 233 (saw "${await text('.list-head .muted')}")`);
await shot('all-list-spruce');
await page.click('.view-switch button:nth-child(2)'); await shot('all-cards');
await clickText('.card-size button', 'S'); await page.waitForSelector('.items.cards-s'); await shot('all-cards-small');
const small = await count('.item');
const perRow = (sel) => page.$$eval(sel, (els) => { const top = els[0].getBoundingClientRect().top; return els.filter((e) => e.getBoundingClientRect().top === top).length; });
const nS = await perRow('.item');
await clickText('.card-size button', 'L'); await page.waitForSelector('.items.cards-l'); await shot('all-cards-large');
const nL = await perRow('.item');
await clickText('.card-size button', 'M'); await page.waitForSelector('.items.cards-m');
const nM = await perRow('.item');
check(nS > nM && nM > nL && small > 0, `card sizes: small fits ${nS} across, medium ${nM}, large ${nL}`);
// A site with only a tiny tab icon: shown small and sharp, not blown up to fill the card.
await fill('#omnibox', 'site3.example.com'); // pictures load as they come into view, so bring that site's bookmarks up
await page.waitForFunction(() => document.querySelectorAll('.thumb-site.icon-small img').length > 0, { timeout: 15000 });
const tiny = await page.$eval('.thumb-site.icon-small img', (i) => ({ natural: i.naturalWidth, shown: Math.round(i.getBoundingClientRect().width) }));
check(tiny.natural === 16 && tiny.shown <= 32, `a ${tiny.natural} px tab icon is drawn at ${tiny.shown} px, not stretched`);
await shot('all-cards-icons');
await page.click('.omni .iconbtn');
await page.click('.view-switch button:nth-child(3)'); await shot('all-compact');
await page.click('.view-switch button:nth-child(1)');
check(await count('.side .navrow') === 5, `collections tree has Work, HVAC, Outdoors, Hunting, Home server (saw ${await count('.side .navrow')})`);

// Delete, Undo, Trash.
await clickText('.side .navbtn', 'Inbox');
await page.waitForFunction(() => document.querySelector('.list-head h1')?.textContent === 'Inbox' && document.querySelectorAll('.item').length === 59);
const before = await count('.item');
await page.click('.item', { button: 'right' });
await clickText('.menu button', 'Delete');
await waitText('Moved to the Trash');
check(await count('.item') === before - 1, 'delete takes it out of the list');
await clickText('.toast .btn', 'Undo');
await page.waitForFunction((n) => document.querySelectorAll('.item').length === n, {}, before);
check(true, 'Undo puts it back');

// Phone size.
await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true });
await new Promise((r) => setTimeout(r, 300));
await shot('phone-inbox');
await page.click('.menu-btn'); await shot('phone-menu');
await clickText('.side .navbtn', 'Later');
await shot('phone-later');
check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: nothing spills off the side');
await page.setViewport({ width: 1280, height: 800 });

// The session ends while the app is open.
const client = await page.createCDPSession();
await client.send('Network.clearBrowserCookies');
await page.click('[aria-label="Check for changes"]').catch(() => {}); // a background check may already have noticed
await page.waitForSelector('.gate input[type=password]');
check(true, 'an ended session lands on the sign-in screen');
await page.type('.gate input[type=password]', 'nope nope nope');
await page.keyboard.press('Enter');
await waitText('Wrong password');
await fill('.gate input[type=password]', PW);
await page.keyboard.press('Enter');
await page.waitForSelector('.item');
check(true, 'signing in again brings the list back');
await shot('signed-in-again');

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
