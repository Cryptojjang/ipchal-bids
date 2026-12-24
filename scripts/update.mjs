// 입찰 알리미: 나라장터 입찰공고(물품·용역·공사) 수집 → data/bids.json
// env: DATA_GO_KR_KEY (공공데이터포털 일반 인증키, Decoding)
import fs from 'node:fs';

const KEY = process.env.DATA_GO_KR_KEY;
if (!KEY) { console.error('DATA_GO_KR_KEY 없음'); process.exit(1); }
const BASE = 'https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/';
const KINDS = { 물품: 'getBidPblancListInfoThng02', 용역: 'getBidPblancListInfoServc02', 공사: 'getBidPblancListInfoCnstwk02' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const kst = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3);
const fmt = d => kst(d).toISOString().slice(0, 16).replace(/[-T:]/g, '');      // YYYYMMDDHHMM (KST)
const nowKST = kst().toISOString().slice(0, 16).replace('T', ' ');

async function call(op, bgn, end, page) {
  const u = `${BASE}${op}?serviceKey=${encodeURIComponent(KEY)}&pageNo=${page}&numOfRows=999&inqryDiv=1&inqryBgnDt=${bgn}&inqryEndDt=${end}&type=json`;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); const t = await r.text();
      const j = JSON.parse(t);
      const b = j.response?.body; if (!b) throw new Error(t.slice(0, 200));
      return { total: +b.totalCount || 0, items: Array.isArray(b.items) ? b.items : (b.items?.item ? [].concat(b.items.item) : []) };
    } catch (e) { console.log('retry', op, page, e.message.slice(0, 120)); await sleep([5, 10, 20, 30, 45, 0][i] * 1000); }
  }
  throw new Error('call failed ' + op);
}
const num = v => { const n = Number(String(v || '').replace(/,/g, '')); return isFinite(n) && n > 0 ? n : 0; };
function slim(x, kind) {
  return {
    id: `${x.bidNtceNo}-${x.bidNtceOrd}`, no: x.bidNtceNo, k: kind,
    t: x.bidNtceNm, o: x.ntceInsttNm || '', d: x.dminsttNm || '',
    m: x.cntrctCnclsMthdNm || '', s: x.sucsfbidMthdNm ? String(x.sucsfbidMthdNm).split('-')[0] : '',
    p: num(x.presmptPrce) || num(x.asignBdgtAmt),
    c: (x.bidClseDt || '').slice(0, 16), r: (x.bidNtceDt || '').slice(0, 10),
    cl: x.pubPrcrmntClsfcNm || x.pubPrcrmntMidClsfcNm || x.prdctClsfcNoNm || x.mainCnsttyNm || '',
    ntc: x.ntceKindNm === '변경공고' ? 1 : 0
  };
}


// 공공데이터포털 API가 GitHub 서버에서 잠깐 안 열릴 때가 있다(fetch failed).
// 이전 자료가 36시간 안에 갱신됐으면 경고만 남기고 정상 종료해 실패 메일을 막는다.
function staleGuard(err) {
  let ageH = Infinity;
  try {
    const prev = JSON.parse(fs.readFileSync('data/bids.json', 'utf8'));
    const t = new Date(String(prev.updatedAtKST).replace(' ', 'T') + ':00+09:00');
    if (!isNaN(t)) ageH = (Date.now() - t.getTime()) / 3600e3;
  } catch {}
  if (ageH < 36) {
    console.log(`::warning::이번 수집 실패(${err.message}). 기존 자료(${ageH.toFixed(1)}시간 전 갱신)를 유지합니다.`);
    process.exit(0);
  }
  console.error(err); process.exit(1);
}

(async () => {
  fs.mkdirSync('data', { recursive: true });
  const prev = fs.existsSync('data/bids.json') ? JSON.parse(fs.readFileSync('data/bids.json', 'utf8')) : { items: [] };
  const store = new Map((prev.items || []).map(b => [b.no, b]));
  const firstSeen = Object.fromEntries((prev.items || []).map(b => [b.no, b.seen]));
  const days = store.size ? 2 : 6;                       // API 조회기간 최대 7일
  const end = new Date(), bgn = new Date(Date.now() - days * 86400e3);
  let calls = 0, got = 0;
  for (const [kind, op] of Object.entries(KINDS)) {
    for (let p = 1; p <= 30; p++) {
      const { total, items } = await call(op, fmt(bgn), fmt(end), p); calls++;
      for (const x of items) {
        if (!x.bidNtceNo || x.ntceKindNm === '취소공고') { if (x.bidNtceNo) store.delete(x.bidNtceNo); continue; }
        const b = slim(x, kind);
        const old = store.get(b.no);
        if (!old || old.id <= b.id) store.set(b.no, b);
        got++;
      }
      if (p * 999 >= total) break;
      await sleep(300);
    }
  }
  const t0 = kst().toISOString().slice(0, 10);
  const nowStr = kst().toISOString().slice(0, 16).replace('T', ' ');
  const items = [...store.values()].filter(b => b.c && b.c >= nowStr).map(b => {
    b.seen = firstSeen[b.no] || t0;
    return b;
  }).sort((a, b) => a.c < b.c ? -1 : 1);
  fs.writeFileSync('data/bids.json', JSON.stringify({ updatedAtKST: nowKST, source: '조달청 나라장터 입찰공고정보서비스(공공데이터포털)', total: items.length, items }));
  console.log(`호출 ${calls}회, 받은 공고 ${got}건, 마감 전 공고 ${items.length}건 저장`);
})().catch(staleGuard);
