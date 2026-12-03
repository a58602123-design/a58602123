'use strict';
// GET /api/source?p=<TDX 路徑>  只轉送白名單內的 TDX 資料，讓 CDN 快取，所有伺服器實例共用。
const {direct, ttlFor} = require('../lib/tdx');
const {send} = require('../lib/http');
module.exports = async (req, res) => {
  const p = String((req.query || {}).p || ''), ttl = ttlFor(p);
  if (!ttl) return send(res, 400, {error: '不支援的資料'});
  try {
    return send(res, 200, await direct(p), ttl);
  } catch (err) {
    return send(res, err.busy ? 429 : 503, {error: '官方資料暫時查不到', cause: String(err.message || err)});
  }
};
