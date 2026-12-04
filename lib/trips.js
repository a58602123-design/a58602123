'use strict';
// 把官方資料接上路線設定，算出某天某方向的全部轉乘組合。
const tdx = require('./tdx');
const {plan} = require('./planner');
const routes = require('./routes');

// 全部路線用到的公車合成一次查（免費金鑰每分鐘只能查 5 次）
const ALL_BUSES = routes.config.routes.flatMap(r => r.legs.flatMap(l => l.routes));

// mode=fast：回家方向把 also 的路線（例如往臺西）一起排進來，依出發時間混在一起，每班標明終點。
async function tripsFor(routeId, dir, date, fetcher, mode) {
  const r = routes.getRoute(routeId);
  if (!r) throw Object.assign(new Error('沒有這條路線'), {status: 404});
  const own = await oneRoute(r, dir, date, fetcher);
  if (mode !== 'fast' || dir !== 'home' || !(r.also || []).length) return own;
  const others = await Promise.all(r.also.map(id => oneRoute(routes.getRoute(id), dir, date, fetcher)));
  const trips = [own, ...others].flatMap(x => x.trips).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return {...own, mode, trips, empty: [own, ...others].every(x => x.empty.length) ? own.empty : []};
}

async function oneRoute(r, dir, date, fetcher) {
  const segs = routes.segments(r, dir);
  const names = ALL_BUSES;
  const options = await Promise.all(segs.map(async s => {
    if (s.kind === 'hsr') return tdx.thsr(s.from, s.to, date, fetcher);
    const lists = await Promise.all(s.routes.map(no => tdx.busTrips(names, no, s.from, s.to, date, fetcher)));
    return lists.flat();
  }));
  const empty = segs.map((s, i) => options[i].length ? null : (s.kind === 'hsr' ? '高鐵' : s.routes.join('/') + ' 公車')).filter(Boolean);
  const trips = empty.length ? [] : plan(segs, options, {...routes.config, transfer: {...routes.config.transfer, ...r.transfer}});
  for (const t of trips) { t.routeId = r.id; t.dest = dir === 'home' ? r.home.name : r.city.name; }
  return {route: routes.publicRoute(r), dir, date, trips, empty};
}
module.exports = {tripsFor};
