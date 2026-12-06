// 입찰 알리미 공통 매칭 (웹·발송 공용)
// cond = { t:[물품|용역|공사], k:'키워드1,키워드2'(하나라도), x:'제외어', a:최소(만원), b:최대(만원), s:1(소액수의 제외) }
function bidMatch(items, cond, now) {
  const t = cond.t || [];
  const ks = String(cond.k || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  const xs = String(cond.x || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  const a = (+cond.a || 0) * 10000, b = (+cond.b || 0) * 10000;
  const out = [];
  for (const it of items) {
    if (it.c && it.c < now) continue;
    if (t.length && !t.includes(it.k)) continue;
    const hay = `${it.t} ${it.o} ${it.d} ${it.cl}`.toLowerCase();
    if (ks.length && !ks.some(k => hay.includes(k))) continue;
    if (xs.length && xs.some(k => hay.includes(k))) continue;
    if (a && it.p && it.p < a) continue;
    if (b && it.p && it.p > b) continue;
    if (cond.s && /소액수의/.test(it.s || '')) continue;
    out.push(it);
  }
  return out.sort((x, y) => x.c < y.c ? -1 : 1);
}
function bidDday(c, now) {
  if (!c) return '';
  const d = Math.floor((Date.parse(c.slice(0, 10)) - Date.parse(now.slice(0, 10))) / 86400000);
  return d <= 0 ? '오늘 마감' : 'D-' + d;
}
function bidUrl(it) { const [no, ord] = it.id.split('-'); return `https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=${no}&bidPbancOrd=${ord}`; }
function won(p) { if (!p) return '금액 미공개'; return p >= 1e8 ? (p / 1e8).toFixed(p >= 1e9 ? 0 : 1).replace(/\.0$/, '') + '억원' : Math.round(p / 1e4).toLocaleString() + '만원'; }
if (typeof module !== 'undefined') module.exports = { bidMatch, bidDday, bidUrl, won };
