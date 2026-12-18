/* 選股看板盤中即時：向證交所「基本市況報導」(mis.twse.com.tw) 取即時成交價。
 * 只收看板自己的股號（t=上市、o=上櫃），最多 120 檔；CDN 快取 30 秒，避免對證交所頻繁請求。
 * 不是官方保證即時：證交所該網站本身約每 5 秒更新、可能延遲，頁面會標出資料時間。
 *
 * 取價順序（12/14 修：華通跌停鎖死時 z 是「-」、委買是「-」、委賣第一檔是 0.0000＝市價賣單，舊版取到 0）：
 *   1. z：本次快照的成交價
 *   2. trade.z：證交所附的「最近一筆成交」
 *   3. 委買第一檔、委賣第一檔（只取大於 0 的價；0.0000 是市價單，不是價格）
 * 防呆：價格必須大於 0，且在當日跌停 w～漲停 u 之間（沒有 u/w 時用昨收 ±10.5%）；
 *       不合格就回 p=null、bad=原因，並寫一筆 console.warn（Vercel Runtime Logs 查得到）。
 */
'use strict';
const MIS = 'https://mis.twse.com.tw/stock/api/getStockInfo.jsp';
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const pos = v => { const n = num(v); return n != null && n > 0 ? n : null; };
/* 五檔字串 "614.0000_613.0000_..."：取第一個大於 0 的價 */
function firstPos(s) {
  if (!s || s === '-') return null;
  for (const x of String(s).split('_')) { const n = pos(x); if (n != null) return n; }
  return null;
}

function pick(m) {
  const z = pos(m.z);
  if (z != null) return [z, 'z'];
  const tz = pos((m.trade || {}).z);
  if (tz != null) return [tz, 'trade'];
  const b = firstPos(m.b);
  if (b != null) return [b, 'bid'];
  const a = firstPos(m.a);
  if (a != null) return [a, 'ask'];
  return [null, 'none'];
}

function check(p, y, u, w, isIndex) {
  if (p == null) return 'no_price';
  if (!(p > 0)) return 'not_positive';
  if (y == null || !(y > 0)) return 'no_prev_close';
  if (isIndex) return Math.abs(p / y - 1) > 0.15 ? 'index_out_of_range' : '';
  if (u != null && w != null) return (p > u + 1e-6 || p < w - 1e-6) ? 'out_of_limit' : '';
  return Math.abs(p / y - 1) > 0.105 ? 'out_of_10pct' : '';
}

function quote(m) {
  const isIndex = m.c === 't00' || m.c === 'o00';
  const y = num(m.y), u = pos(m.u), w = pos(m.w);
  const [p0, src] = pick(m);
  const bad = check(p0, y, u, w, isIndex);
  const rec = { p: bad ? null : p0, y, o: num(m.o), h: num(m.h), l: num(m.l), v: num(m.v), t: m.t || '', d: m.d || '', traded: src === 'z', src };
  if (!isIndex) { rec.u = u; rec.w = w; rec.lim = !bad && p0 === w ? 'down' : !bad && p0 === u ? 'up' : ''; }
  if (bad) {
    rec.bad = bad;
    console.warn('[live-anomaly] ' + JSON.stringify({ c: m.c, bad, p: p0, src, z: m.z, tz: (m.trade || {}).z, b: m.b, a: m.a, y: m.y, u: m.u, w: m.w, t: m.t, d: m.d }));
  }
  return rec;
}

async function handler(req, res) {
  const raw = String((req.query && req.query.c) || '');
  const items = raw.split(',').filter(x => /^[to]\d{4,6}[A-Z]?$/.test(x)).slice(0, 120);
  const ex = ['tse_t00.tw', 'otc_o00.tw'].concat(items.map(x => (x[0] === 't' ? 'tse_' : 'otc_') + x.slice(1) + '.tw'));
  const out = { ok: false, fetched: new Date().toISOString(), region: process.env.VERCEL_REGION || '', stocks: {}, index: {}, anomalies: 0 };
  /* 12/17 修：證交所一次查 20 檔以上常超過 8 秒（實測 22 檔逾時、12 檔正常），而且一批失敗整頁就沒資料。
   * 改成每批 10 檔、同時送、每批逾時 6 秒重試一次；有一批成功就回 ok，失敗的批次列在 failed。 */
  async function batch(list) {
    const url = MIS + '?json=1&delay=0&ex_ch=' + encodeURIComponent(list.join('|')) + '&_=' + Date.now();
    let err;
    for (let k = 0; k < 2; k++) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://mis.twse.com.tw/stock/index.jsp' }, signal: AbortSignal.timeout(6000) });
        if (!r.ok) throw new Error('MIS ' + r.status);
        return (await r.json()).msgArray || [];
      } catch (e) { err = e; }
    }
    throw err;
  }
  const groups = [];
  for (let i = 0; i < ex.length; i += 10) groups.push(ex.slice(i, i + 10));
  const results = await Promise.allSettled(groups.map(batch));
  const failed = [];
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') { failed.push(groups[i].map(x => x.slice(4, -3)).join(',')); out.error = String((r.reason && r.reason.message) || r.reason); return; }
    for (const m of r.value) {
      const rec = quote(m);
      if (rec.bad) out.anomalies++;
      if (m.c === 't00') out.index.taiex = rec; else if (m.c === 'o00') out.index.otc = rec; else out.stocks[m.c] = rec;
    }
  });
  out.ok = failed.length < groups.length;
  if (failed.length) { out.failed = failed; console.warn('[live-failed]', JSON.stringify({ failed, error: out.error })); }
  /* 12/18：有批次沒回的「不完整」結果只快取 5 秒，讓網頁 8 秒後的補抓能拿到新的一輪；完整結果照舊快取 30 秒 */
  res.setHeader('Cache-Control', !out.ok ? 'no-store' : failed.length ? 'public, s-maxage=5' : 'public, s-maxage=30, stale-while-revalidate=30');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(out.ok ? 200 : 502).send(JSON.stringify(out));
}
module.exports = handler;
module.exports.quote = quote;
