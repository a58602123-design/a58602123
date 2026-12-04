'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {tripsFor} = require('../lib/trips');
const tdx = require('../lib/tdx');
const {fakeFetch} = require('./fixtures/tdx');

test('臺西：週五 12:00 高鐵 13:39 到雲林，接 14:00 的 1666', async () => {
  tdx._cache.clear();
  const {trips, route} = await tripsFor('taixi', 'home', '2026-12-04', fakeFetch());
  assert.strictEqual(route.home, '臺西');
  const t = trips.find(x => x.steps[1].dep === '14:00');
  assert.ok(t, '應該有 14:00 這班');
  assert.deepStrictEqual(t.steps.map(s => s.no), ['825', '1666']);
  assert.strictEqual(t.end, '15:00');
});

test('臺西：週一沒有 14:00，改 15:00；1666A 也算進來', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor('taixi', 'home', '2026-12-07', fakeFetch());
  const deps = trips.map(t => t.steps[1].dep);
  assert.ok(!deps.includes('14:00'));
  assert.ok(deps.includes('15:00'));
  assert.ok(trips.some(t => t.steps[1].no === '1666A'));
});

test('臺西出門：週五 13:40 1666A 接得上高鐵', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor('taixi', 'out', '2026-12-04', fakeFetch());
  assert.ok(trips.some(t => t.start === '13:40' && t.steps[0].no === '1666A'));
});

test('南公館路線轉乘時間不受影響（仍 25 分）', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor('nangongguan', 'home', '2026-12-04', fakeFetch());
  for (const t of trips) assert.ok(t.steps[1].wait >= 25);
});
