'use strict';
// 交通部 TDX 運輸資料流通服務。金鑰放在 Vercel 環境變數 TDX_CLIENT_ID / TDX_CLIENT_SECRET。
// 沒有金鑰時用未登入模式（每個 IP 每天只有 20 次，只適合本機測試）。
// 免費基礎會員點數很少，所以每份資料都在記憶體快取，API 回應也請 CDN 快取。
const {weekday} = require('./time');
const BASE = 'https://tdx.transportdata.tw/api/basic/v2/';
const TOKEN_URL = 'https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token';
const cache = new Map();
let token = null;

async function getToken(fetcher) {
  const id = process.env.TDX_CLIENT_ID, secret = process.env.TDX_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (token && token.until > Date.now()) return token.value;
  const body = new URLSearchParams({grant_type: 'client_credentials', client_id: id, client_secret: secret});
  const r = await fetcher(TOKEN_URL, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body, signal: AbortSignal.timeout(8000)});
  if (!r.ok) throw new Error('TDX 金鑰無法換取 token：HTTP ' + r.status);
  const j = await r.json();
  token = {value: j.access_token, until: Date.now() + (Number(j.expires_in || 3600) - 300) * 1000};
  return token.value;
}

// 免費會員每把金鑰每分鐘只能查 5 次。Vercel 每個伺服器實例的記憶體各自獨立，
// 所以在 Vercel 上一律經過自己的 /api/source 轉一手，讓 CDN 替所有實例共用同一份結果。
const TTL = [
  [/^Rail\/THSR\/DailyTimetable\/TrainDate\/\d{4}-\d\d-\d\d\?\$format=JSON$/, 6 * 3600],
  [/^Bus\/Schedule\/InterCity\?\$filter=[^&]+&\$format=JSON$/, 12 * 3600],
  [/^Bus\/EstimatedTimeOfArrival\/InterCity\/[0-9A-Za-z]+\?\$filter=[^&]+&\$format=JSON$/, 60]
];
const ttlFor = path => (TTL.find(([re]) => re.test(path)) || [])[1] || 0;

class TdxError extends Error {}
async function direct(path, fetcher = fetch) {
  const t = await getToken(fetcher);
  const headers = {'Accept': 'application/json', 'Accept-Encoding': 'gzip'};
  if (t) headers.Authorization = 'Bearer ' + t;
  const r = await fetcher(BASE + path, {headers, signal: AbortSignal.timeout(9000)});
  if (!r.ok) {
    const e = new TdxError('TDX ' + path.split('?')[0] + '：HTTP ' + r.status + (t ? '' : '（伺服器沒有讀到 TDX 金鑰）') + ' ' + (await r.text().catch(() => '')).slice(0, 160));
    e.busy = r.status === 429;
    throw e;
  }
  return r.json();
}

async function viaSource(path) {
  const r = await fetch(`https://${process.env.VERCEL_URL}/api/source?p=${encodeURIComponent(path)}`, {signal: AbortSignal.timeout(12000)});
  const j = await r.json();
  if (!r.ok) { const e = new TdxError(j.cause || j.error); e.busy = r.status === 429; throw e; }
  return j;
}

// 同一份資料同時被要好幾次時（例如兩段公車），只真的查一次
const pending = new Map();
async function get(path, fetcher) {
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.value;
  if (pending.has(path)) return pending.get(path);
  const p = (async () => {
    const value = !fetcher && process.env.VERCEL_URL ? await viaSource(path) : await direct(path, fetcher);
    cache.set(path, {value, until: Date.now() + ttlFor(path) * 1000});
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    return value;
  })();
  pending.set(path, p);
  try { return await p; } finally { pending.delete(path); }
}

// 免費金鑰每分鐘只能查 5 次，所以一天的高鐵只查 1 次（全部車次，兩個方向共用），
// 一條路線用到的公車也合成 1 次查完。打開網頁最多 2 次，再加 1 次即時到站。

// 高鐵當日時刻（官方每日時刻表，含加班、停駛後的實際班表）
async function thsr(from, to, date, fetcher) {
  const list = await get(`Rail/THSR/DailyTimetable/TrainDate/${date}?$format=JSON`, fetcher);
  return parseThsr(list, from, to);
}
function parseThsr(list, from, to) {
  const out = [];
  for (const x of list) {
    const st = x.StopTimes || [];
    const a = st.findIndex(s => s.StationID === from), b = st.findIndex(s => s.StationID === to);
    if (a < 0 || b <= a) continue;
    out.push({no: String(Number(x.DailyTrainInfo.TrainNo)), dep: st[a].DepartureTime || st[a].ArrivalTime, arr: st[b].ArrivalTime || st[b].DepartureTime});
  }
  return out.sort((p, q) => p.dep.localeCompare(q.dep));
}

const DAY_KEYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// 公路客運每站表定時刻。names 是這條路線用到的全部公車（例如 7102、7104、7111），合成一次查。
function busPath(names) {
  const f = [...new Set(names)].sort().map(n => `RouteName/Zh_tw eq '${String(n).replace(/'/g, "''")}'`).join(' or ');
  return `Bus/Schedule/InterCity?$filter=${encodeURIComponent(f)}&$format=JSON`;
}
// 取出 route 這路公車當天行駛、而且先經過 from 再經過 to 的班次
async function busTrips(names, route, from, to, date, fetcher) {
  const list = await get(busPath(names), fetcher);
  return parseBus(list.filter(sub => (sub.RouteName?.Zh_tw || sub.SubRouteName?.Zh_tw) === route), from, to, date);
}
function parseBus(list, from, to, date) {
  const day = DAY_KEYS[weekday(date)], out = [];
  for (const sub of list) {
    for (const t of sub.Timetables || []) {
      if (!t.ServiceDay || !t.ServiceDay[day]) continue;
      const stops = t.StopTimes || [];
      const a = stops.findIndex(s => s.StopName.Zh_tw === from);
      const b = stops.findIndex(s => s.StopName.Zh_tw === to);
      if (a < 0 || b <= a) continue;
      out.push({
        no: sub.SubRouteName.Zh_tw, direction: sub.Direction,
        dep: stops[a].DepartureTime || stops[a].ArrivalTime,
        arr: stops[b].ArrivalTime || stops[b].DepartureTime
      });
    }
  }
  return out;
}

// 公車即時預估到站（秒）。只查單一站，快取 60 秒。
async function busEta(route, stop, fetcher) {
  const filter = encodeURIComponent(`StopName/Zh_tw eq '${stop.replace(/'/g, "''")}'`);
  const list = await get(`Bus/EstimatedTimeOfArrival/InterCity/${encodeURIComponent(route)}?$filter=${filter}&$format=JSON`, fetcher);
  return list.map(e => ({no: e.SubRouteName?.Zh_tw || route, direction: e.Direction, seconds: e.EstimateTime ?? null, status: e.StopStatus}));
}

module.exports = {thsr, busTrips, busPath, busEta, parseThsr, parseBus, direct, ttlFor, _cache: cache};
