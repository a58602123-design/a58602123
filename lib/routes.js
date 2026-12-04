'use strict';
// 路線設定：每條路線 = 高鐵大站 ⇄ 高鐵在地站 ⇄ 一段或多段公車 ⇄ 家。
// 設定寫在 data/routes.json（私有 repo），程式不寫死任何地點。
const config = require('../data/routes.json');

function getRoute(id) {
  return config.routes.find(r => r.id === (id || config.default)) || null;
}
// 給前端的公開資訊：只有名稱和站名，不含內部設定。
function publicRoute(r) {
  return {
    id: r.id, home: r.home.name, city: r.city.name, local: r.local.name,
    stops: r.legs.map(l => l.toLabel), notes: r.familyNotes || [],
    // 一起比較的鄰近終點（例如南公館也看往臺西的車），首頁會多出「最快」和「從臺西出發」
    also: (r.also || []).map(getRoute).filter(Boolean).map(a => ({id: a.id, home: a.home.name}))
  };
}
function listRoutes() { return {default: config.default, routes: config.routes.map(publicRoute)}; }

// 回家方向：高鐵 大站→在地站，然後公車各段依序。
// 出門方向：公車各段反向，最後高鐵 在地站→大站。
function segments(r, dir) {
  const list = rawSegments(r, dir);
  list.forEach((s, i) => { s.fromTailo = i ? list[i - 1].toTailo : (dir === 'home' ? r.city.tailo + ' ko-thih tsām' : r.home.tailo); });
  return list;
}
function rawSegments(r, dir) {
  const rail = (from, to) => ({kind: 'hsr', from: from.station, to: to.station, fromLabel: from.name + '高鐵站', toLabel: to.name + '高鐵站', toTailo: to.tailo + ' ko-thih tsām'});
  if (dir === 'home') {
    return [rail(r.city, r.local), ...r.legs.map(l => ({kind: 'bus', routes: l.routes, from: l.from, to: l.to, fromLabel: l.fromLabel, toLabel: l.toLabel, toTailo: l.toTailo}))];
  }
  const back = [...r.legs].reverse().map((l, i, arr) => ({
    kind: 'bus', routes: l.routes, from: l.to, to: l.from, fromLabel: l.toLabel, toLabel: l.fromLabel,
    toTailo: i + 1 < arr.length ? arr[i + 1].toTailo : r.local.tailo + ' ko-thih tsām'
  }));
  return [...back, rail(r.local, r.city)];
}
module.exports = {config, getRoute, publicRoute, listRoutes, segments};
