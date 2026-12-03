'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {_test: {tailoTime, tailoSegments}} = require('../api/taigi');
const {tripsFor} = require('../lib/trips');
const tdx = require('../lib/tdx');
const {fakeFetch} = require('./fixtures/tdx');

test('十一點唸 tsa̍p-it tiám', () => {
  assert.strictEqual(tailoTime('11:00'), 'tsa̍p-it tiám');
  assert.strictEqual(tailoTime('18:20'), 'àm-sî la̍k tiám jī-tsa̍p hun');
});

test('每一步一段短句，最後一段說到哪裡、幾點', async () => {
  tdx._cache.clear();
  const {trips} = await tripsFor(undefined, 'home', '2026-12-04', fakeFetch());
  const seg = tailoSegments(trips.find(t => t.start === '08:50'));
  assert.strictEqual(seg.length, 3);
  assert.match(seg[0], /^Lâm-káng ko-thih tsām, peh tiám gōo-tsa̍p hun, it sann khòng tshit hō ko-thih\.$/);
  assert.match(seg[1], /^Hûn-lîm ko-thih tsām, tsa̍p tiám gōo-tsa̍p-gōo hun, tshit it khòng jī ê hō kong-tshia\.$/);
  assert.match(seg[2], /Lâm kong-kuán, tsa̍p-jī tiám tsa̍p-la̍k hun\.$/);
});
