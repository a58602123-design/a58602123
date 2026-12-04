'use strict';
// 把官方資料接上路線設定，算出某天某方向的全部轉乘組合。
const tdx = require('./tdx');
const {plan} = require('./planner');
const routes = require('./routes');

async function tripsFor(routeId, dir, date, fetcher) {
  const r = routes.getRoute(routeId);
  if (!r) throw Object.assign(new Error('沒有這條路線'), {status: 404});
  const segs = routes.segments(r, dir);
  const names = r.legs.flatMap(l => l.routes);
  const options = await Promise.all(segs.map(async s => {
    if (s.kind === 'hsr') return tdx.thsr(s.from, s.to, date, fetcher);
    const lists = await Promise.all(s.routes.map(no => tdx.busTrips(names, no, s.from, s.to, date, fetcher)));
    return lists.flat();
  }));
  const empty = segs.map((s, i) => options[i].length ? null : (s.kind === 'hsr' ? '高鐵' : s.routes.join('/') + ' 公車')).filter(Boolean);
  const trips = empty.length ? [] : plan(segs, options, {...routes.config, transfer: {...routes.config.transfer, ...r.transfer}});
  return {route: routes.publicRoute(r), dir, date, trips, empty};
}
module.exports = {tripsFor};
