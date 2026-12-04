/* 台語語音：意傳科技「媠聲」免費展示服務（會限流）。
 * 不當成任意文字轉語音的轉送站：伺服器依路線設定重新算出那一組轉乘，只唸算出來的內容。
 * 用固定教育部台羅拼音，不經過漢字轉台羅，避免「十一點」唸錯。
 */
'use strict';
const {tripsFor} = require('../lib/trips');
const {validDate} = require('../lib/time');
const cache = new Map(), MAX_CACHE = 40;
const TAI_DIGITS = ['khòng', 'it', 'jī', 'sann', 'sì', 'gōo', 'la̍k', 'tshit', 'peh', 'káu'];
function tailoNumber(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new RangeError('number unsupported');
  if (n < 10) return TAI_DIGITS[n];
  if (n === 10) return 'tsa̍p';
  if (n < 20) return 'tsa̍p-' + TAI_DIGITS[n - 10];
  const tens = TAI_DIGITS[Math.floor(n / 10)] + '-tsa̍p';
  return n % 10 ? tens + '-' + TAI_DIGITS[n % 10] : tens;
}
function tailoTime(value) {
  const [hour, minute] = value.split(':').map(Number);
  let period = '', h = hour;
  if (hour >= 18) { period = 'àm-sî '; h -= 12; }
  else if (hour >= 13) { period = 'ē-poo '; h -= 12; }
  else if (hour === 0) { period = 'pànn-mê '; h = 12; }
  return period + tailoNumber(h) + ' tiám' + (minute ? ' ' + tailoNumber(minute) + ' hun' : '');
}
const digits = code => [...code].map(c => TAI_DIGITS[Number(c)] ?? (c === 'A' ? 'ê' : c === 'B' ? 'pi' : '')).filter(Boolean).join(' ');
// 一步一段短句：長句子合成後尾巴容易糊掉。
function tailoSegments(trip) {
  const parts = trip.steps.map(s => s.fromTailo + ', ' + tailoTime(s.dep) + ', ' + digits(s.no) + (s.kind === 'hsr' ? ' hō ko-thih.' : ' hō kong-tshia.'));
  const last = trip.steps[trip.steps.length - 1];
  parts[parts.length - 1] += ' ' + last.toTailo + ', ' + tailoTime(last.arr) + '.';
  return parts;
}
function json(res, status, message, extra = {}) {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ok: status === 200, message, ...extra}));
}
// iPhone Safari probes audio with Range: bytes=0-1 and will not start playback
// when that probe comes back as a full 200. Partial responses must not be stored
// as if they were the whole MP3.
function sendMp3(req,res,buffer){
 res.setHeader('Content-Type','audio/mpeg');
 res.setHeader('Accept-Ranges','bytes');
 res.setHeader('X-Content-Type-Options','nosniff');
 const total=buffer.length;
 const range=String((req.headers&&(req.headers.range||req.headers.Range))||'');
 const match=/^bytes=(\d+)-(\d*)$/.exec(range);
 if(!match){
  res.statusCode=200;
  res.setHeader('Content-Length',String(total));
  res.setHeader('Cache-Control','public, max-age=86400, s-maxage=604800');
  return res.end(buffer);
 }
 let start=Number(match[1]);
 let end=match[2]===''?total-1:Number(match[2]);
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=total||end<start){
  res.statusCode=416;
  res.setHeader('Content-Range','bytes */'+total);
  res.setHeader('Cache-Control','no-store');
  return res.end();
 }
 end=Math.min(end,total-1);
 const slice=buffer.subarray(start,end+1);
 res.statusCode=206;
 res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+total);
 res.setHeader('Content-Length',String(slice.length));
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('CDN-Cache-Control','no-store');
 res.setHeader('Vercel-CDN-Cache-Control','no-store');
 return res.end(slice);
}
async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, '只支援GET');
  const q = req.query || {};
  const dir = String(q.dir || ''), date = String(q.date || ''), start = String(q.start || ''), part = Number(q.part || 0);
  if (!['home', 'out'].includes(dir) || !validDate(date) || !/^\d\d:\d\d$/.test(start) || !Number.isInteger(part)) return json(res, 400, '參數錯誤');
  let segments;
  try {
    const {trips} = await tripsFor(q.route ? String(q.route) : undefined, dir, date, undefined, q.mode === 'fast' ? 'fast' : undefined);
    const trip = trips.find(t => t.start === start && (!q.dest || t.dest === String(q.dest)));
    if (!trip) return json(res, 404, '找不到這組車次');
    segments = tailoSegments(trip);
  } catch (err) { return json(res, err.status || 503, '班表暫時查不到'); }
  if (q.check === 'text') return json(res, 200, '台羅文字', {segments});
  const kip = segments[part];
  if (!kip) return json(res, 400, '沒有這一段');
  const hit = cache.get(kip);
  if (hit) return sendMp3(req, res, hit);
  try {
    const audio = await fetch('https://hapsing.ithuan.tw/bangtsam?taibun=' + encodeURIComponent(kip), {
      headers: {'User-Agent': 'family-transit-pwa/2.0', 'Accept': 'audio/mpeg'}, signal: AbortSignal.timeout(25000)
    });
    if (!audio.ok) return json(res, 503, '台語語音暫時無法使用，請按國語');
    const buffer = Buffer.from(await audio.arrayBuffer());
    const looksMp3 = buffer.length > 400 && (buffer.subarray(0, 3).toString('ascii') === 'ID3' || (buffer[0] === 255 && (buffer[1] & 224) === 224));
    if (!looksMp3 || buffer.length > 3 * 1024 * 1024) return json(res, 503, '台語語音沒有成功產生，請按國語');
    cache.set(kip, buffer); if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    return sendMp3(req, res, buffer);
  } catch (err) { return json(res, 503, '台語語音連線逾時，請按國語'); }
}
module.exports = handler;
module.exports._test = {tailoTime, tailoNumber, tailoSegments, sendMp3};
