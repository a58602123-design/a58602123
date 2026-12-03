'use strict';
// GET /api/eta?route=<id>&bus=7111&stop=南公館  公車即時到站，只接受路線設定裡有的公車和站牌。
const {getRoute} = require('../lib/routes');
const {busEta} = require('../lib/tdx');
const {send} = require('../lib/http');
module.exports = async (req, res) => {
  const q = req.query || {}, r = getRoute(q.route ? String(q.route) : undefined);
  const bus = String(q.bus || ''), stop = String(q.stop || '');
  const allowed = r && r.legs.some(l => l.routes.some(no => bus.startsWith(no)) && (l.from === stop || l.to === stop));
  if (!allowed) return send(res, 400, {error: '不支援的公車或站牌'});
  const base = r.legs.flatMap(l => l.routes).find(no => bus.startsWith(no));
  try {
    const list = await busEta(base, stop);
    return send(res, 200, {bus, stop, list: list.filter(e => e.no === bus), checkedAt: new Date().toISOString()}, 60);
  } catch (err) {
    return send(res, 503, {error: '即時到站暫時查不到', cause: String(err.message || err)});
  }
};
