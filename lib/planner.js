'use strict';
// 轉乘配對（純函式，不連網）。
// 每一段都有一串班次 {no, dep, arr}。從第一段的每一班出發，後面每段都接「最早趕得上的那一班」。
// 最後同一個到達時間只留最晚出發的那組，長輩不用為同一個結果提早出門。
const {toMin} = require('./time');

function gapNeeded(prev, next, transfer) {
  if (prev.kind === 'hsr' && next.kind === 'bus') return transfer.hsrToBus;
  if (prev.kind === 'bus' && next.kind === 'hsr') return transfer.busToHsr;
  return transfer.busToBus;
}

function plan(segs, options, {transfer, maxWait}) {
  const found = [];
  for (const first of options[0]) {
    const steps = [{...segs[0], ...first}];
    let ok = true;
    for (let i = 1; i < segs.length; i++) {
      const prevArr = toMin(steps[i - 1].arr);
      const need = gapNeeded(segs[i - 1], segs[i], transfer);
      const next = options[i].filter(o => toMin(o.dep) - prevArr >= need)
        .sort((a, b) => toMin(a.dep) - toMin(b.dep))[0];
      if (!next || toMin(next.dep) - prevArr > maxWait) { ok = false; break; }
      steps.push({...segs[i], ...next, wait: toMin(next.dep) - prevArr});
    }
    if (ok) found.push({start: steps[0].dep, end: steps[steps.length - 1].arr, steps});
  }
  const byEnd = new Map();
  for (const t of found) {
    const old = byEnd.get(t.end);
    if (!old || toMin(t.start) > toMin(old.start)) byEnd.set(t.end, t);
  }
  return [...byEnd.values()].sort((a, b) => toMin(a.start) - toMin(b.start));
}
module.exports = {plan};
