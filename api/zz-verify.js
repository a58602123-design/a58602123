'use strict';
/* 暫時：核對用，向證交所取月成交資料（合併前刪除） */
module.exports = async (req, res) => {
  const codes = String(req.query.c || '').split(',').filter(x => /^\d{4}$/.test(x)).slice(0, 8);
  const months = String(req.query.m || '').split(',').filter(x => /^\d{6}$/.test(x)).slice(0, 14);
  const out = {};
  for (const c of codes.concat(req.query.ix ? ['IX'] : [])) for (const m of months) {
    const u = c === 'IX' ? `https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${m}01&response=json` : `https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${m}01&stockNo=${c}&response=json`;
    try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) }); const j = await r.json(); out[c + '_' + m] = { stat: j.stat, fields: j.fields, data: j.data }; }
    catch (e) { out[c + '_' + m] = { err: String(e) }; }
    await new Promise(r => setTimeout(r, 350));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(out));
};
