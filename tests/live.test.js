'use strict';
/* 盤中報價取價與防呆。測資是 2026-12-14 12:22 證交所基本市況報導的實際回應（節錄欄位）。 */
const test = require('node:test');
const assert = require('node:assert');
const { quote } = require('../api/live.js');

const huatong = { c: '2313', z: '-', a: '0.0000_183.5000_184.0000_184.5000_185.0000_', b: '-', trade: { t: '12:22:04', v: 1, z: '183.5000' }, y: '203.5000', u: '223.5000', w: '183.5000', o: '201.0000', h: '201.0000', l: '183.5000', v: '49583', t: '12:22:14', d: '20261214' };
const unimicron = { c: '3037', z: '-', a: '615.0000_616.0000_', b: '614.0000_613.0000_', trade: { z: '614.0000' }, y: '604.0000', u: '664.0000', w: '544.0000', v: '21734', t: '12:22:00', d: '20261214' };
const gce = { c: '2368', z: '639.0000', a: '641.0000_', b: '639.0000_', y: '648.0000', u: '712.0000', w: '584.0000', t: '12:22:00', d: '20261214' };

test('跌停鎖死：不再把委賣的 0.0000（市價單）當價格，改用最近一筆成交 183.5', () => {
  const q = quote(huatong);
  assert.strictEqual(q.p, 183.5);
  assert.strictEqual(q.src, 'trade');
  assert.strictEqual(q.lim, 'down');
  assert.ok(!q.bad);
});

test('本次沒成交：用最近一筆成交價，不用委買價', () => {
  const q = quote(unimicron);
  assert.strictEqual(q.p, 614);
  assert.strictEqual(q.src, 'trade');
});

test('有成交價：直接用 z', () => {
  const q = quote(gce);
  assert.strictEqual(q.p, 639);
  assert.strictEqual(q.traded, true);
});

test('沒有成交、委買委賣只有 0：p=null 並標異常', () => {
  const q = quote({ ...huatong, trade: undefined, a: '0.0000_', b: '-' });
  assert.strictEqual(q.p, null);
  assert.strictEqual(q.bad, 'no_price');
});

test('沒有最近成交時，委賣跳過 0 取第一個正價', () => {
  const q = quote({ ...huatong, trade: undefined });
  assert.strictEqual(q.p, 183.5);
  assert.strictEqual(q.src, 'ask');
});

test('超出漲跌停或為 0：擋下', () => {
  assert.strictEqual(quote({ ...gce, z: '0.0000', trade: { z: '0' }, a: '-', b: '-' }).bad, 'no_price');
  assert.strictEqual(quote({ ...gce, z: '800.0000' }).bad, 'out_of_limit');
  assert.strictEqual(quote({ ...gce, z: '500.0000', u: undefined, w: undefined }).bad, 'out_of_10pct');
});

test('指數：不受 10% 限制，但 ±15% 以外擋下', () => {
  assert.strictEqual(quote({ c: 't00', z: '37097.40', y: '36814.39' }).p, 37097.4);
  assert.strictEqual(quote({ c: 't00', z: '0', y: '36814.39' }).bad, 'no_price');
});

/* 12/18：有批次沒回時的回應（證交所一輪只回一部分） */
function fakeRes() { return { h: {}, code: 0, body: '', setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; } }; }
async function callWith(fetchImpl, c) {
  const handler = require('../api/live.js');
  const keep = global.fetch, warn = console.warn;
  global.fetch = fetchImpl; console.warn = () => {};
  try { const res = fakeRes(); await handler({ query: { c } }, res); return res; } finally { global.fetch = keep; console.warn = warn; }
}
const codes12 = ['t2313', 't3037', 't2368', 't2330', 't2317', 't2454', 't2308', 't2382', 't2303', 't3711', 't2412', 't2881'].join(',');
const okBatch = url => ({ ok: true, json: async () => ({ msgArray: decodeURIComponent(url.split('ex_ch=')[1].split('&')[0]).split('|').map(x => ({ ...gce, c: x.slice(4, -3) })) }) });

test('一批沒回：仍回 200、列出 failed，而且只快取 5 秒（讓網頁補抓拿得到新的一輪）', async () => {
  const res = await callWith(async url => { if (url.includes('2881')) throw new Error('timeout'); return okBatch(url); }, codes12);
  const j = JSON.parse(res.body);
  assert.strictEqual(res.code, 200);
  assert.strictEqual(j.ok, true);
  assert.deepStrictEqual(j.failed, ['2303,3711,2412,2881']);   /* 每批 10 檔，前面先放加權、櫃買兩個指數 */
  assert.ok(j.stocks['2313'] && !j.stocks['2881']);
  assert.strictEqual(res.h['Cache-Control'], 'public, s-maxage=5');
});

test('全部都回：快取 30 秒；全部沒回：502 不快取', async () => {
  const a = await callWith(async url => okBatch(url), codes12);
  assert.strictEqual(a.h['Cache-Control'], 'public, s-maxage=30, stale-while-revalidate=30');
  assert.strictEqual(JSON.parse(a.body).failed, undefined);
  const b = await callWith(async () => { throw new Error('timeout'); }, codes12);
  assert.strictEqual(b.code, 502);
  assert.strictEqual(b.h['Cache-Control'], 'no-store');
});
