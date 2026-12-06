// 입찰 알리미 매일 발송 (GitHub Actions 08:00 KST)
// node scripts/send.mjs [data/bids.json] [--dry] [--force]   env: ALIMI_ADMIN_KEY
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { bidMatch, bidDday, bidUrl, won } = require('./match.cjs');

const API = 'https://ipchal-alimi.pages.dev/api/admin';
const SITE = 'https://ipchal-alimi.pages.dev';
const KEY = process.env.ALIMI_ADMIN_KEY;
const args = process.argv.slice(2);
const DRY = args.includes('--dry'), FORCE = args.includes('--force');
const dataPath = args.find(a => !a.startsWith('--')) || 'data/bids.json';
if (!KEY) { console.error('ALIMI_ADMIN_KEY 없음'); process.exit(1); }

const kst = new Date(Date.now() + 9 * 3600e3);
const now = kst.toISOString().slice(0, 16).replace('T', ' ');
const today = now.slice(0, 10);
const WD = '일월화수목금토'[kst.getUTCDay()];
const items = JSON.parse(fs.readFileSync(dataPath, 'utf8')).items || [];
const api = async (p, body) => {
  const r = await fetch(API + p, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': KEY, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + await r.text());
  return r.json();
};
const cut = (s, n) => (s = String(s || '').replace(/\s+/g, ' ').trim()).length > n ? s.slice(0, n - 1) + '…' : s;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const a = (url, t) => `<a href="${esc(url)}">${esc(t)}</a>`;
function condQuery(c) {
  const q = new URLSearchParams();
  if (c.t?.length) q.set('t', c.t.join(',')); if (c.k) q.set('k', c.k); if (c.x) q.set('x', c.x);
  if (c.a) q.set('a', c.a); if (c.b) q.set('b', c.b); if (c.s) q.set('s', '1');
  const s = q.toString(); return s ? '/?' + s : '/';
}
const line = (i, n) => `<b>${n}. [${bidDday(i.c, now)}] ${i.k}</b> ${a(bidUrl(i), cut(i.t, 60))}\n   ${esc(cut(i.d || i.o, 22))} · ${won(i.p)} · 마감 ${i.c.slice(5, 16).replace('-', '/')}`;

const { subs } = await api('/subs');
const messages = [];
for (const s of subs) {
  if (!FORCE && s.lastSent && Date.now() - s.lastSent < 18 * 3600e3) continue;
  const matched = bidMatch(items, s.cond || {}, now);
  const sent = new Set(s.sent || []);
  const first = sent.size === 0;
  const fresh = matched.filter(i => !sent.has(i.no));
  const pick = fresh.slice(0, 12);
  const urgent = matched.filter(i => sent.has(i.no) && bidDday(i.c, now) === 'D-1').slice(0, 5);
  if (!pick.length && !urgent.length) continue;
  const parts = [`📑 <b>입찰 알리미 · ${today.slice(5).replace('-', '/')}(${WD})</b>`];
  if (pick.length) {
    parts.push(first ? `지금 참여할 수 있는 맞춤 입찰 ${matched.length}건 중 마감 순으로 ${pick.length}건이에요.` : `내 조건에 맞는 새 입찰공고 ${fresh.length}건${fresh.length > pick.length ? ` (그중 ${pick.length}건)` : ''}`);
    parts.push(pick.map((i, k) => line(i, k + 1)).join('\n\n'));
  }
  if (urgent.length) parts.push('⏰ 내일 마감\n' + urgent.map(i => `• ${a(bidUrl(i), cut(i.t, 50))}`).join('\n'));
  parts.push(`👉 ${a(SITE + condQuery(s.cond || {}), `내 맞춤 입찰 ${matched.length}건 전체 보기 · 조건 바꾸기`)}\n그만 받기: /stop`);
  parts.push('※ 참가자격·제출서류는 나라장터 원문 공고를 꼭 확인하세요.');
  messages.push({ chatId: s.chatId, text: parts.join('\n\n'), html: true, ids: first ? matched.map(i => i.no) : fresh.map(i => i.no) });
}
console.log(`구독 ${subs.length}명, 보낼 메시지 ${messages.length}건 (기준 ${now}, 공고 ${items.length}건)`);
if (DRY) { for (const m of messages) console.log('---- ' + m.chatId + '\n' + m.text); process.exit(0); }
let ok = 0, fail = 0;
for (let i = 0; i < messages.length; i += 40) {
  const { results } = await api('/send', { messages: messages.slice(i, i + 40) });
  for (const r of results) r.ok ? ok++ : (fail++, console.log('실패', r.chatId, r.err));
}
console.log(`발송 완료: 성공 ${ok}, 실패 ${fail}`);
