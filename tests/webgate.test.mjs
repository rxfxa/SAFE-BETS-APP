// The web version's lock (index.html betaLock + tiers.js webOnly): off claude.ai the app opens only with a personal access
// code signed by the owner's key; a bad code is refused, a good one opens the app and is remembered in that browser.
// Uses a throwaway test key (made here, never saved) and a .localhost hostname.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0; const check = (n, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${info ? ' :: ' + info : ''}`); if (!ok) fails++; };
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), pj = publicKey.export({ format: 'jwk' });
const emH = e => crypto.createHash('sha256').update('sb-email-v1:' + e.trim().toLowerCase()).digest('hex').slice(0, 16);
const sign = (t, days, em) => { const P = { v: 1, t, e: days ? Math.floor(Date.now() / 1000) + days * 86400 : 0, i: crypto.randomBytes(6).toString('hex') }; if (em) P.m = emH(em); const pay = Buffer.from(JSON.stringify(P)).toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(pay), { key: privateKey, dsaEncoding: 'ieee-p1363' }); return `SB1-${pay}.${sig.toString('base64url')}`; };
const plans = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'plans.json'), 'utf8')), publicKey: { kty: 'EC', crv: 'P-256', x: pj.x, y: pj.y } };
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/plans.json') { r.writeHead(200, { 'content-type': T['.json'] }); return r.end(JSON.stringify(plans)); }
  const f = path.join(ROOT, u === '/' ? 'index.html' : u); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => server.listen(0, r)); const port = server.address().port;
const browser = await chromium.launch();  // safebets.localhost: a secure context (as a real https host is) that isn't plain localhost
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(`http://safebets.localhost:${port}/`); await page.waitForSelector('#betaCode', { timeout: 30000 }).catch(() => null);
check('the web version asks for an access code', !!(await page.$('#betaCode')) && /private beta/i.test(await page.textContent('#betaLock')));
await page.fill('#betaEm', 'a@b.co'); await page.fill('#betaCode', 'SB1-notacode.' + 'x'.repeat(60)); await page.click('#betaCodeF button'); await page.waitForTimeout(400);
check('a bad code is refused with a reason', !!(await page.$('#betaLock')) && /valid|damaged|look like/.test(await page.textContent('#betaCodeE')), await page.textContent('#betaCodeE'));
check('the landing page shows the plans and the 21+ notice', /Plans/.test(await page.textContent('#betaLock')) && /1-800-GAMBLER/.test(await page.textContent('#betaLock')));
const ec = sign('high', 30, 'Tester@Example.com');
await page.fill('#betaEm', 'someone@else.com'); await page.fill('#betaCode', ec); await page.click('#betaCodeF button'); await page.waitForTimeout(600);
check('a code bound to an email is refused with another email', !!(await page.$('#betaLock')) && /match/.test(await page.textContent('#betaCodeE')), await page.textContent('#betaCodeE'));
await page.fill('#betaEm', ' tester@example.com '); await page.click('#betaCodeF button'); await page.waitForTimeout(800);
check('the same code opens the app with its own email (any case)', !(await page.$('#betaLock')));
await page.reload(); await page.waitForTimeout(3000);
check('the code is remembered in this browser', !(await page.$('#betaLock')));
const p2 = await (await browser.newContext()).newPage(); await p2.goto(`http://safebets.localhost:${port}/`); await p2.waitForSelector('#betaCode', { timeout: 30000 }).catch(() => null);
check('another browser still needs its own code', !!(await p2.$('#betaCode')));
await p2.fill('#betaEm', 'a@b.co'); await p2.fill('#betaCode', sign('high', -1)); await p2.click('#betaCodeF button'); await p2.waitForTimeout(400);
check('an expired code is refused', /expired/.test(await p2.textContent('#betaCodeE')), await p2.textContent('#betaCodeE'));
check('no page errors', !errs.length, errs.join(' | '));
await browser.close(); server.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
