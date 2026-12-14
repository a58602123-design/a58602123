'use strict';
// 暫時：核對 12/14 看板數字用，合併前刪除
const n = s => parseFloat(String(s).replace(/,/g, ''));
const UA = { 'user-agent': 'Mozilla/5.0' };
async function j(u, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(9000) }); return await r.json(); }
    catch (e) { if (i === tries - 1) return { _err: String(e) }; await new Promise(r => setTimeout(r, 600)); }
  }
}
module.exports = async (req, res) => {
  const what = String(req.query.w || '');
  const out = {};
  if (what === 'twse') {
    const codes = String(req.query.c || '').split(',');
    const x = await j('https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261214&type=ALLBUT0999&response=json');
    if (x._err) out.err = x._err;
    for (const t of x.tables || []) {
      const f = t.fields || [];
      if (!f.includes('證券代號')) continue;
      out.fields = f;
      for (const r of t.data || []) if (codes.includes(r[0])) out[r[0]] = r;
    }
  } else if (what === 'tpex') {
    for (const c of String(req.query.c || '').split(',').slice(0, 20)) {
      const x = await j(`https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?code=${c}&date=2026/12/14&response=json`);
      out[c] = x._err ? x._err : (((x.tables || [])[0] || {}).data || []).filter(r => String(r[0]).includes('12/14'));
    }
  } else if (what === 'ix') {
    const rows = [];
    for (const m of ['202608', '202609', '202610', '202611', '202612']) {
      const x = await j(`https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${m}01&response=json`);
      for (const d of x.data || []) rows.push([d[0], n(d[4]), n(d[5])]);
      if (x._err) out['err' + m] = x._err;
    }
    out.rows = rows;
  } else if (what === 'bft') {
    const codes = String(req.query.c || '').split(',');
    const x = await j('https://www.twse.com.tw/rwd/zh/afterTrading/BFT41U?date=20261214&selectType=ALL&response=json');
    if (x._err) out.err = x._err;
    out.fields = x.fields || ((x.tables || [])[0] || {}).fields;
    const data = x.data || ((x.tables || [])[0] || {}).data || [];
    out.n = data.length;
    for (const r of data) if (codes.includes(String(r[0]).trim())) out[String(r[0]).trim()] = r;
  } else if (what === 'blk') {
    const x = await j('https://www.twse.com.tw/rwd/zh/block/BFIAUU?date=20261214&selectType=S&response=json');
    if (x._err) out.err = x._err;
    out.fields = x.fields || ((x.tables || [])[0] || {}).fields;
    out.data = x.data || ((x.tables || [])[0] || {}).data || [];
  } else if (what === 'hist') {
    for (const c of String(req.query.c || '').split(',').slice(0, 4)) {
      const rows = [];
      for (const m of ['202611', '202612']) {
        const x = await j(`https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${m}01&stockNo=${c}&response=json`);
        for (const d of x.data || []) rows.push([d[0], n(d[1]), n(d[6])]);
      }
      out[c] = rows;
    }
  }
  res.setHeader('cache-control', 'no-store');
  res.json(out);
};
