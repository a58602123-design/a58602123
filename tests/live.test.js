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
