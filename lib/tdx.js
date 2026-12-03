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
  [/^Rail\/THSR\/DailyTimetable\/OD\/\d{4}\/to\/\d{4}\/\d{4}-\d\d-\d\d\?\$format=JSON$/, 6 * 3600],
  [/^Bus\/Schedule\/InterCity\/[0-9A-Za-z]+\?\$format=JSON$/, 12 * 3600],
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

async function get(path, fetcher) {
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = !fetcher && process.env.VERCEL_URL ? await viaSource(path) : await direct(path, fetcher);
  cache.set(path, {value, until: Date.now() + ttlFor(path) * 1000});
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return value;
}

// 高鐵當日時刻（官方每日時刻表，含加班、停駛後的實際班表）
async function thsr(from, to, date, fetcher) {
  const list = await get(`Rail/THSR/DailyTimetable/OD/${from}/to/${to}/${date}?$format=JSON`, fetcher);
  return parseThsr(list);
}
function parseThsr(list) {
  return list.map(x => ({
    no: String(Number(x.DailyTrainInfo.TrainNo)),
    dep: x.OriginStopTime.DepartureTime,
    arr: x.DestinationStopTime.ArrivalTime
  }));
}

const DAY_KEYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// 公路客運每站表定時刻，取出當天行駛、而且先經過 from 再經過 to 的班次
async function busTrips(route, from, to, date, fetcher) {
  const list = await get(`Bus/Schedule/InterCity/${encodeURIComponent(route)}?$format=JSON`, fetcher);
  return parseBus(list, from, to, date);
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

module.exports = {thsr, busTrips, busEta, parseThsr, parseBus, direct, ttlFor, _cache: cache};
