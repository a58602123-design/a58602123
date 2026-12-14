'use strict';
/* 暫時：核對用，向證交所取月成交資料並算指標（合併前刪除） */
const n = s => parseFloat(String(s).replace(/,/g, ''));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const r2 = v => Math.round(v * 100) / 100;
module.exports = async (req, res) => {
  const codes = String(req.query.c || '').split(',').filter(x => /^(\d{4}|IX)$/.test(x)).slice(0, 3);
  const months = String(req.query.m || '').split(',').filter(x => /^\d{6}$/.test(x)).slice(0, 14);
  const end = String(req.query.d || '115/12/11');
  const out = {};
  for (const c of codes) {
    let rows = [];
    for (const m of months) {
      const u = c === 'IX' ? `https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${m}01&response=json` : `https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${m}01&stockNo=${c}&response=json`;
      try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) }); const j = await r.json();
        for (const d of j.data || []) rows.push(c === 'IX' ? { d: d[0], c: n(d[4]), v: n(d[2]) } : { d: d[0], c: n(d[6]), v: n(d[1]) / 1000, h: n(d[4]), l: n(d[5]) });
      } catch (e) { out[c + '_err_' + m] = String(e); }
      await new Promise(r => setTimeout(r, 300));
    }
    rows = rows.filter(x => x.d <= end && isFinite(x.c));
    const i = rows.length - 1, C = rows.map(x => x.c), V = rows.map(x => x.v);
    const ma = k => i + 1 >= k ? r2(mean(C.slice(i + 1 - k, i + 1))) : null;
    const prevYearLast = rows.filter(x => x.d < end.slice(0, 3) + '/01/01').slice(-1)[0];
    out[c] = { days: rows.length, first: rows[0] && rows[0].d, last: rows[i] && rows[i].d, close: C[i], prev: C[i - 1], pct: r2((C[i] / C[i - 1] - 1) * 100), vol: r2(V[i]),
      ma5: ma(5), ma20: ma(20), ma60: ma(60), ma240: ma(240),
      hi20_excl: Math.max(...C.slice(i - 20, i)), lo20_excl: Math.min(...C.slice(i - 20, i)), hi20_incl: Math.max(...C.slice(i - 19, i + 1)), lo20_incl: Math.min(...C.slice(i - 19, i + 1)),
      vr_prev20: r2(V[i] / mean(V.slice(i - 20, i))), vr_incl20: r2(V[i] / mean(V.slice(i - 19, i + 1))), vr_prev5: r2(V[i] / mean(V.slice(i - 5, i))),
      r20: r2((C[i] / C[i - 20] - 1) * 100), ytd: prevYearLast ? r2((C[i] / prevYearLast.c - 1) * 100) : null, ytdBase: prevYearLast && prevYearLast.d,
      hi240c: Math.max(...C.slice(Math.max(0, i - 239), i + 1)), hi240h: rows[0].h ? Math.max(...rows.slice(Math.max(0, i - 239), i + 1).map(x => x.h)) : null };
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(out));
};
