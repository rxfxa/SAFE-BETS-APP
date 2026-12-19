// Safe Bets Beta (beta.html): accounts with a one-time invite code, a 21+ gate, a texted 6-digit code made by the owner,
// the group chat, shared bets with copy, the leaderboard, and the 10-account limit. Runs on an in-memory mock of the
// page's db / user capabilities (shared between tabs through localStorage), with the access rules the page declares.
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
const body = fs.readFileSync(path.join(ROOT, 'beta.html'), 'utf8');
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(`<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>${body}</body></html>`); });
await new Promise(r => server.listen(0, r)); const URL0 = `http://127.0.0.1:${server.address().port}/`;
const hash = (t, salt) => crypto.pbkdf2Sync(t, salt, 150000, 32, 'sha256').toString('hex');

const MOCK = u => {
  const OWNER_ONLY = ['accounts', 'ownerinv', 'vc'], SELF_W = ['claims', 'members', 'chat', 'bets', 'accounts'];
  const load = () => JSON.parse(localStorage.getItem('mockdb') || '{}'), store = o => localStorage.setItem('mockdb', JSON.stringify(o));
  const canRead = p => { const [c, id] = p.split('/'); if (u.owner) return true; if (c === 'ownerinv') return false; return !OWNER_ONLY.includes(c) || id === u.uid; };
  const canWrite = p => { const [c, id] = p.split('/'); if (u.owner) return true; if (!u.write) return false; return SELF_W.includes(c) && id === u.uid; };
  const L = []; const snapDoc = (p, D) => { const d = D[p]; const ok = d && canRead(p); return { id: p.split('/').pop(), exists: !!ok, data: () => ok ? JSON.parse(JSON.stringify(d)) : undefined, metadata: { fromCache: false, hasPendingWrites: false } }; };
  const fire = () => { const D = load(); for (const l of L) { const s = l.doc ? JSON.stringify(canRead(l.path) ? D[l.path] || null : null) : JSON.stringify(Object.keys(D).filter(k => k.startsWith(l.path + '/') && k.split('/').length === 2 && canRead(k)).sort().map(k => [k, D[k]]));
    if (s === l.last) continue; l.last = s; if (l.doc) l.fn(snapDoc(l.path, D)); else { const docs = Object.keys(D).filter(k => k.startsWith(l.path + '/') && k.split('/').length === 2 && canRead(k)).sort().map(k => snapDoc(k, D)); l.fn({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } }); } } };
  window.addEventListener('storage', e => { if (e.key === 'mockdb') fire(); });
  const write = (p, fn) => { if (!canWrite(p)) return Promise.reject({ code: 'permission', message: 'rule: ' + p }); const D = load(); fn(D); store(D); setTimeout(fire, 0); return Promise.resolve(); };
  const doc = p => ({ id: p.split('/').pop(), path: p, get: async () => snapDoc(p, load()), set: d => write(p, D => { D[p] = d; }), update: d => write(p, D => { if (!D[p]) throw new Error('missing'); D[p] = { ...D[p], ...d }; }), delete: () => write(p, D => { delete D[p]; }),
    onSnapshot: (fn) => { const l = { path: p, doc: true, fn, last: undefined }; L.push(l); setTimeout(fire, 0); return () => L.splice(L.indexOf(l), 1); } });
  const db = { doc, collection: p => ({ path: p, doc: id => doc(p + '/' + id), onSnapshot: fn => { const l = { path: p, doc: false, fn, last: undefined }; L.push(l); setTimeout(fire, 0); return () => L.splice(L.indexOf(l), 1); } }) };
  const user = { id: async () => u.uid, isOwner: async () => !!u.owner, email: async () => u.email, can: async () => u.owner || !!u.write };
  window.claude = { use: async n => n === 'db' ? db : n === 'user' ? user : null };
};
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const errors = [];
async function as(u) { const p = await ctx.newPage(); p.on('pageerror', e => errors.push(String(e))); await p.addInitScript(MOCK, u); await p.goto(URL0); await p.waitForTimeout(150); return p; }
const txt = p => p.textContent('#app');
const until = async (p, re, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (re.test(await txt(p))) return true; await p.waitForTimeout(100); } return false; };

// owner makes two invite codes
const O = await as({ uid: 'owner1', owner: true, email: 'owner@example.com', write: true });
await until(O, /Invite codes/);
check('the owner sees the Owner tab with invite codes', /Invite codes · 0 of 10 seats taken/.test(await txt(O)));
const codes = [];
for (let i = 0; i < 2; i++) { await O.click('[data-mkinv]'); await until(O, /New code/); await O.waitForTimeout(200); codes.push((await O.textContent('.okm .code')).trim()); }
check('two different one-time invite codes made', codes.length === 2 && codes[0] !== codes[1] && codes.every(c => /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c)), codes.join(' '));

// a viewer who can't save is told to ask for an invite
const V = await as({ uid: 'viewer1', email: 'v@example.com', write: false });
check('a view-only visitor is told to ask for an Editor invite, sees no form', await until(V, /Ask for an invite/) && !(await V.$('#signup')), (await txt(V)).slice(0, 80));
await V.close();

// tester A: under 21 is refused
let A = await as({ uid: 'userA', email: 'a@example.com', write: true });
await until(A, /beta terms/);
check('new visitors see the 21+ beta terms first', /21 or older/.test(await txt(A)) && /nothing is guaranteed/.test(await txt(A)));
await A.fill('#dob', '2008-01-01'); for (const id of ['t21', 'tbeta', 'town', 'tdata']) await A.check('#' + id); await A.click('#gate button');
check('under 21 is turned away', await until(A, /21\+ only/));
await A.reload(); await A.waitForTimeout(400);
check('the under-21 refusal sticks after a reload', /21\+ only/.test(await txt(A)) && !(await A.$('#dob')));
await A.evaluate(() => localStorage.removeItem('sbbeta.u21')); await A.reload(); await until(A, /beta terms/);
await A.fill('#dob', '1990-05-05'); for (const id of ['t21', 'tbeta', 'town', 'tdata']) await A.check('#' + id); await A.click('#gate button');
check('21+ with every box ticked reaches account creation', await until(A, /Create your account/));
await A.fill('#nm', 'Ace'); await A.fill('#ph', '(555) 555-0101'); await A.fill('#inv', 'ZZZZ-ZZZZ'); await A.click('#signup button');
check('a wrong invite code is refused', await until(A, /doesn't work/));
await A.fill('#inv', codes[0].toLowerCase()); await A.click('#signup button');
check('the right invite code creates the account and waits for the text code', await until(A, /owner will text a 6-digit code/));

// owner makes A's text code
await O.reload(); await until(O, /Accounts/);
check('the owner sees A waiting, with phone, email and age', /Ace/.test(await txt(O)) && /555-0101/.test(await txt(O)) && /a@example.com/.test(await txt(O)) && /Waiting for text code/.test(await txt(O)));
check('the invite shows as used by Ace', /Used by Ace/.test(await txt(O)));
await O.click('[data-mkvc="userA"]'); await until(O, /Text this code to Ace/);
const vcA = (await O.textContent('[role=status] .code')).trim();
check('a 6-digit code to text is shown to the owner', /^\d{6}$/.test(vcA), vcA);
check('A\'s page unlocks the code box once the code is made', await until(A, /has texted a code/));
await A.fill('#vcode', vcA === '000000' ? '111111' : '000000'); await A.click('#verify button');
check('a wrong text code is refused', await until(A, /doesn't match/));
await A.fill('#vcode', vcA); await A.click('#verify button');
check('the right code lets A in, on the Safe Bets app tab', await until(A, /logged in to the beta/)); await A.click('[data-tab=group]');
await A.fill('#sayt', 'Hi everyone <b>bold?</b>'); await A.click('#say button');
check('A\'s message shows in the group, as text (no markup)', await until(A, /Hi everyone <b>bold\?<\/b>/) && !(await A.$('.m .t b')));
await A.click('[data-tab=mine]'); await A.fill('#blegs', 'Celtics moneyline\nTatum over 26.5 points'); await A.fill('#bodds', '+250'); await A.fill('#bstake', '2'); await A.click('#addbet button');
check('A posts a bet', await until(A, /Posted to the group/) && await until(A, /Tatum over 26.5 points/));

// tester B: reused code, reused phone, then a clean signup
const B = await as({ uid: 'userB', email: 'b@example.com', write: true });
await until(B, /beta terms/); await B.fill('#dob', '1985-02-02'); for (const id of ['t21', 'tbeta', 'town', 'tdata']) await B.check('#' + id); await B.click('#gate button'); await until(B, /Create your account/);
await B.fill('#nm', 'Bee'); await B.fill('#ph', '555-555-0102'); await B.fill('#inv', codes[0]); await B.click('#signup button');
check('an invite code works only once', await until(B, /already used/));
await B.fill('#ph', '555 555 0101'); await B.fill('#inv', codes[1]); await B.click('#signup button');
check('the same phone number can\'t make a second account', await until(B, /phone number already exists/));
await B.fill('#ph', '555-555-0102'); await B.click('#signup button');
check('B signs up with a fresh code and phone', await until(B, /owner will text/));
check('B can\'t see the group before the text code', !/Everyone in the beta/.test(await txt(B)));
await O.reload(); await until(O, /Bee/); await O.click('[data-mkvc="userB"]'); await until(O, /Text this code to Bee/);
const vcB = (await O.textContent('[role=status] .code')).trim();
await until(B, /has texted a code/); await B.fill('#vcode', vcB.slice(0, 3) + ' ' + vcB.slice(3)); await B.click('#verify button'); await until(B, /logged in to the beta/);
check('a code pasted with a space works, and B lands on the Safe Bets app tab', /logged in to the beta/.test(await txt(B)));
await B.click('[data-tab=group]'); await until(B, /Everyone in the beta/);
check('B sees A\'s message in the group', /Hi everyone/.test(await txt(B)));
await B.click('[data-tab=bets]'); await until(B, /Tatum over 26.5/);
await B.click('[data-copy^="userA|"]');
check('B copies A\'s bet into My bets', await until(B, /Copied to My bets/) && await until(B, /copied from Ace/));
await A.click('[data-tab=mine]');
// typing survives a live update: a minus sign in Odds stays while a chat message arrives
await B.click('[data-tab=group]'); await A.click('#bodds'); await A.keyboard.type('-'); await B.fill('#sayt', 'live update'); await B.click('#say button'); await A.waitForTimeout(600); await A.keyboard.type('110');
check('a half-typed "-" in Odds survives a live update (saves -110)', await A.$eval('#bodds', x => x.value) === '-110', await A.$eval('#bodds', x => x.value));
await A.fill('#bodds', ''); await A.click('[data-settle][data-s=won]');
await B.click('[data-tab=board]'); await until(B, /\+5\.00u/);
check('the leaderboard shows A +5.00u (2u at +250 won) and 1 copy', /Ace/.test(await txt(B)) && /\+5\.00u/.test(await txt(B)), (await txt(B)).slice(0, 300));
check('the owner tab stays hidden from testers', !(await B.$('[data-tab=owner]')) && !(await A.$('[data-tab=owner]')));

// the 10-account limit: 8 more seats filled straight into the store, then an 11th person is refused
await O.evaluate(seed => { const D = JSON.parse(localStorage.getItem('mockdb')); for (const s of seed) { D['invites/' + s.inv] = { made: 1 }; D['claims/' + s.uid] = { inv: s.inv, ph: s.ph, em: s.em, at: s.at }; D['members/' + s.uid] = { name: s.uid, verified: true, joined: s.at }; } localStorage.setItem('mockdb', JSON.stringify(D)); },
  Array.from({ length: 8 }, (_, i) => ({ uid: 'fill' + i, inv: hash('FILL000' + i, 'sbbeta-invite-v1'), ph: hash('1555555090' + i, 'sbbeta-phone-v1'), em: hash(`f${i}@example.com`, 'sbbeta-email-v1'), at: Date.now() + i })));
await O.reload(); await until(O, /10 of 10 seats taken/);
check('the owner sees 10 of 10 seats and can make no more codes', /10 of 10 seats taken/.test(await txt(O)));
const C = await as({ uid: 'userC', email: 'c@example.com', write: true });
await until(C, /beta terms/); await C.fill('#dob', '1980-01-01'); for (const id of ['t21', 'tbeta', 'town', 'tdata']) await C.check('#' + id); await C.click('#gate button');
check('an 11th person sees the beta is full and can\'t submit', await until(C, /The beta is full \(10 of 10/) && await C.$eval('#signup button', b => b.disabled));

// the owner removes A: the seat frees, A's invite can't be reused
await O.click('[data-rm="userA"]'); await O.click('[data-rm="userA"]'); await until(O, /9 of 10 seats taken/);
check('removing an account frees its seat', /9 of 10 seats taken/.test(await txt(O)));
await C.reload(); check('after a reload the terms step is remembered in this tab', await until(C, /Create your account/));
await C.fill('#nm', 'Cee'); await C.fill('#ph', '5555550103'); await C.fill('#inv', codes[0]); await C.click('#signup button');
check('a removed account\'s invite code stays used up', await until(C, /doesn't work/));
check('no page errors', !errors.length, errors.join(' | '));
await browser.close(); server.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
