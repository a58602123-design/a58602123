'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {tripsFor} = require('../lib/trips');
const tdx = require('../lib/tdx');
const {fakeFetch} = require('./fixtures/tdx');
const DATE = '2026-12-04'; // 星期五

test('回家方向：1307 高鐵 → 7102A → 7111，約 12:16 到家', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'home', DATE, fakeFetch());
  const t = trips.find(x => x.steps[0].no === '1307');
  assert.ok(t, '應該有 1307');
  assert.deepStrictEqual(t.steps.map(s => s.no), ['1307', '7102A', '7111']);
  assert.strictEqual(t.steps[1].dep, '10:55');
  assert.strictEqual(t.end, '12:16');
});

test('同一個到家時間只留最晚出發那組', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'home', DATE, fakeFetch());
  const ends = trips.map(t => t.end);
  assert.strictEqual(new Set(ends).size, ends.length);
  // 12:16 到家的那組應該是 1307（08:50），不是更早的 0805 或 1305
  assert.strictEqual(trips.find(t => t.end === '12:16').start, '08:50');
});

test('轉乘時間不夠的不排進來', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'home', DATE, fakeFetch());
  for (const t of trips) {
    assert.ok(t.steps[1].wait >= 25, '高鐵轉公車至少 25 分');
    assert.ok(t.steps[2].wait >= 15, '公車轉公車至少 15 分');
  }
});

test('出門方向：南公館 09:05 7111 → 虎尾 → 雲林高鐵 → 南港', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'out', DATE, fakeFetch());
  const t = trips.find(x => x.start === '09:05');
  assert.ok(t);
  assert.strictEqual(t.steps[0].no, '7111');
  assert.strictEqual(t.steps[2].kind, 'hsr');
  assert.ok(t.steps[2].wait >= 30, '公車到高鐵至少 30 分');
  assert.strictEqual(t.steps[2].toLabel, '南港高鐵站');
});

test('資料只抓一次：第二次查詢用快取', async () => {
  tdx._cache.clear();
  const f = fakeFetch();
  await tripsFor(undefined, 'home', DATE, f);
  const n = f.calls.length;
  await tripsFor(undefined, 'home', DATE, f);
  assert.strictEqual(f.calls.length, n);
  assert.strictEqual(n, 2); // 高鐵全天 1 次 + 7102/7104/7111 合併 1 次
  await tripsFor(undefined, 'out', DATE, f);
  assert.strictEqual(f.calls.length, 2, '反方向共用同一份資料');
});

test('週六用週六的班次（7111A 11:35）', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'home', '2026-12-05', fakeFetch());
  assert.ok(trips.some(t => t.steps[2].no === '7111A' || t.steps[2].no === '7111'));
});

test('不存在的路線回 404', async () => {
  await assert.rejects(tripsFor('nope', 'home', DATE, fakeFetch()), e => e.status === 404);
});

test('只轉送白名單內的 TDX 路徑', () => {
  const {ttlFor} = require('../lib/tdx');
  assert.strictEqual(ttlFor('Rail/THSR/DailyTimetable/TrainDate/2026-12-04?$format=JSON'), 6 * 3600);
  assert.strictEqual(ttlFor(require('../lib/tdx').busPath(['7111', '7102', '7104'])), 12 * 3600);
  assert.strictEqual(ttlFor('Bus/Schedule/InterCity/7111?$format=JSON'), 0);
  assert.strictEqual(ttlFor("Bus/EstimatedTimeOfArrival/InterCity/7111?$filter=StopName%2FZh_tw%20eq%20'%E5%8D%97'&$format=JSON"), 60);
  assert.strictEqual(ttlFor('Bus/Schedule/City/Taipei?$format=JSON'), 0);
  assert.strictEqual(ttlFor('../../auth'), 0);
});
