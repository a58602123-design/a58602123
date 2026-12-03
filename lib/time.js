'use strict';
// 臺灣時間的小工具。時間一律用 "HH:MM" 字串和「當天第幾分鐘」互換。
const toMin = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const toHHMM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const fmt = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'});
const formatDate = d => fmt.format(d);
function validDate(s) {
  if (!/^20\d\d-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00+08:00');
  return !isNaN(d.getTime()) && formatDate(d) === s;
}
// 0=星期日 … 6=星期六（以臺灣中午計算，避免時區跨日）
const weekday = s => new Date(s + 'T12:00:00+08:00').getUTCDay();
module.exports = {toMin, toHHMM, validDate, weekday, formatDate};
