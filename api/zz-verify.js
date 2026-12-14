// 暫時：核對 12/14 官方日成交量，合併前刪除
module.exports = async (req, res) => {
  const out = {};
  const get = async (u) => { try { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } }); return await r.text(); } catch (e) { return 'ERR ' + e.message; } };
  for (const c of ['2330', '2454', '2383', '3017']) {
    const t = await get(`https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=20261214&stockNo=${c}&response=json`);
    try { const j = JSON.parse(t); out[c] = (j.data || []).filter(r => r[0].includes('12/14')); } catch (e) { out[c] = t.slice(0, 200); }
  }
  for (const c of ['8299', '5289']) {
    const t = await get(`https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?code=${c}&date=2026/12/14&response=json`);
    try { const j = JSON.parse(t); const tb = (j.tables || [])[0] || {}; out[c] = (tb.data || []).filter(r => String(r[0]).includes('12/14')); } catch (e) { out[c] = t.slice(0, 200); }
  }
  res.setHeader('cache-control', 'no-store');
  res.json(out);
};
