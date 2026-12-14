/* 選股看板盤中即時：向證交所「基本市況報導」(mis.twse.com.tw) 取即時成交價。
 * 只收看板自己的股號（t=上市、o=上櫃），最多 120 檔；CDN 快取 30 秒，避免對證交所頻繁請求。
 * 不是官方保證即時：證交所該網站本身約每 5 秒更新、可能延遲，頁面會標出資料時間。
 */
'use strict';
const MIS = 'https://mis.twse.com.tw/stock/api/getStockInfo.jsp';
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
function first(s) { if (!s || s === '-') return null; return num(String(s).split('_')[0]); }

module.exports = async (req, res) => {
  const raw = String((req.query && req.query.c) || '');
  const items = raw.split(',').filter(x => /^[to]\d{4,6}[A-Z]?$/.test(x)).slice(0, 120);
  const ex = ['tse_t00.tw', 'otc_o00.tw'].concat(items.map(x => (x[0] === 't' ? 'tse_' : 'otc_') + x.slice(1) + '.tw'));
  const out = { ok: false, fetched: new Date().toISOString(), stocks: {}, index: {} };
  try {
    for (let i = 0; i < ex.length; i += 50) {
      const url = MIS + '?json=1&delay=0&ex_ch=' + encodeURIComponent(ex.slice(i, i + 50).join('|')) + '&_=' + Date.now();
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://mis.twse.com.tw/stock/index.jsp' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('MIS ' + r.status);
      const j = await r.json();
      if (req.query && req.query.raw === '1') { out.raw = (out.raw || []).concat(j.msgArray || []); }
      for (const m of j.msgArray || []) {
        const y = num(m.y), z = num(m.z);
        const last = z != null ? z : (first(m.b) != null ? first(m.b) : first(m.a));
        const rec = { p: last, y, o: num(m.o), h: num(m.h), l: num(m.l), v: num(m.v), t: m.t || '', d: m.d || '', traded: z != null };
        if (m.c === 't00') out.index.taiex = rec; else if (m.c === 'o00') out.index.otc = rec; else out.stocks[m.c] = rec;
      }
    }
    out.ok = true;
  } catch (e) { out.error = String(e.message || e); }
  res.setHeader('Cache-Control', out.ok ? 'public, s-maxage=30, stale-while-revalidate=30' : 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(out.ok ? 200 : 502).send(JSON.stringify(out));
};
