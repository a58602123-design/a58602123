'use strict';
// GET /api/trips?route=<id>&dir=home|out&date=YYYY-MM-DD[&mode=fast]
const {tripsFor} = require('../lib/trips');
const {validDate} = require('../lib/time');
const {send} = require('../lib/http');
module.exports = async (req, res) => {
  const q = req.query || {};
  const dir = String(q.dir || ''), date = String(q.date || '');
  if (!['home', 'out'].includes(dir) || !validDate(date)) return send(res, 400, {error: '方向或日期錯誤'});
  try {
    const data = await tripsFor(q.route ? String(q.route) : undefined, dir, date, undefined, q.mode === 'fast' ? 'fast' : undefined);
    const trips = data.trips.map(t => ({...t, steps: t.steps.map(({kind, no, direction, from, fromLabel, toLabel, dep, arr, wait}) => ({kind, no, direction, from, fromLabel, toLabel, dep, arr, wait}))}));
    return send(res, 200, {...data, trips, checkedAt: new Date().toISOString(), source: '交通部 TDX 運輸資料流通服務（高鐵每日時刻、公路客運表定時刻）'}, 1800);
  } catch (err) {
    return send(res, err.status || (err.busy ? 429 : 503), {error: err.status ? err.message : err.busy ? '現在查的人太多，請過一分鐘再按一次' : '官方班表暫時查不到，請稍後再試', cause: err.status ? undefined : String(err.message || err)});
  }
};
