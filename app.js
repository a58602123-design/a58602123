(() => {
'use strict';
// 長輩畫面：打開 → 按方向 → 只看到「下一班怎麼坐」一張大卡。
// 路線：網址 ?r=<路線代號> 優先，否則用伺服器預設。家人設定可以改。
const $ = id => document.getElementById(id);
const STORE = 'trip-cache-v2';
const toMin = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
let routes = null, route = null, dir = null, data = null, index = 0, audio = null;
// 這次查的是哪一種：哪條路線、哪個方向、要不要把鄰近終點（臺西）一起比最快
let ask = null;

function store() { try { return window.localStorage; } catch (e) { return null; } }
function twNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return {date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`};
}
const addDay = d => new Date(Date.parse(d + 'T12:00:00+08:00') + 864e5).toISOString().slice(0, 10);
function startPoint() {
  const now = twNow(), date = $('date').value || now.date;
  return {date, time: $('time').value || (date === now.date ? now.time : '00:00'), today: now.date};
}
function dayWord(d, today) { return d === today ? '今天' : d === addDay(today) ? '明天' : d.slice(5).replace('-', '月') + '日'; }
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const say = msg => { $('status').textContent = msg; };

function tick() {
  $('clock').textContent = new Intl.DateTimeFormat('zh-TW', {timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(new Date());
}

async function loadRoutes() {
  try {
    routes = await (await fetch('/api/routes')).json();
    store()?.setItem('routes', JSON.stringify(routes));
  } catch (e) { routes = JSON.parse(store()?.getItem('routes') || 'null'); }
  if (!routes) { say('連不上網路，請稍後再開。'); return; }
  const wanted = new URLSearchParams(location.search).get('r') || store()?.getItem('route');
  route = routes.routes.find(r => r.id === wanted) || routes.routes.find(r => r.id === routes.default) || routes.routes[0];
  $('routePick').innerHTML = routes.routes.map(r => `<option value="${esc(r.id)}">${esc(r.city)} ⇄ ${esc(r.home)}</option>`).join('');
  $('family').querySelector('label').hidden = $('routePick').hidden = routes.routes.length < 2;
  applyRoute();
}
function applyRoute() {
  $('routePick').value = route.id;
  // 首頁按鈕：一般兩顆；有鄰近終點（南公館＋臺西）時，回家多一顆「最快」，出門多一顆「從臺西出發」
  const btn = (cls, emoji, main, hint, a) => ({cls, emoji, main, hint, a});
  const list = [];
  if (route.also.length) list.push(btn('home fast', '🚄 ➜ 🏁', `🚄 ${route.city} 回家・最快`, `到${[route.home, ...route.also.map(x => x.home)].join('或')}都算`, {route: route.id, dir: 'home', mode: 'fast'}));
  list.push(btn('home', '🚄 ➜ 🏠', `${list.length ? '🏠 ' : ''}${route.city} 回 ${route.home}`, '', {route: route.id, dir: 'home'}));
  list.push(btn('out', '🏠 ➜ 🚄', `${list.length > 1 ? '🚄 ' : ''}${route.home} 去 ${route.city}`, '', {route: route.id, dir: 'out'}));
  for (const x of route.also) list.push(btn('out', '🏠 ➜ 🚄', `🚄 ${x.home} 去 ${route.city}`, '', {route: x.id, dir: 'out'}));
  $('buttons').className = list.length > 2 ? 'many' : '';
  $('buttons').innerHTML = list.map((b, i) => `<button class="route ${b.cls}" type="button" data-i="${i}"><span class="emoji" aria-hidden="true">${b.emoji}</span><span class="main">${esc(b.main)}</span>${b.hint ? `<span class="hint">${esc(b.hint)}</span>` : ''}</button>`).join('');
  $('buttons').querySelectorAll('button').forEach(el => { el.onclick = () => open(list[el.dataset.i].a); });
  // 不是預設路線時，在首頁直接寫清楚（例如臺西線不到南公館）
  $('routeNote').hidden = route.id === routes.default || !route.notes.length;
  $('routeNote').textContent = '⚠ ' + (route.notes[0] || '');
  $('notes').innerHTML = route.notes.map(n => `<li>${esc(n)}</li>`).join('');
  store()?.setItem('route', route.id);
}

async function fetchDay(date) {
  const key = [ask.route, ask.dir, ask.mode || '', date].join('|');
  try {
    const r = await fetch(`/api/trips?route=${encodeURIComponent(ask.route)}&dir=${ask.dir}&date=${date}${ask.mode ? '&mode=' + ask.mode : ''}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || '查不到');
    // 成功才存，失敗時下面會改用這台手機上次存的結果
    const all = JSON.parse(store()?.getItem(STORE) || '{}');
    all[key] = {savedAt: Date.now(), j};
    for (const k of Object.keys(all).sort((a, b) => all[a].savedAt - all[b].savedAt).slice(0, -6)) delete all[k];
    store()?.setItem(STORE, JSON.stringify(all));
    return {j};
  } catch (e) {
    const old = JSON.parse(store()?.getItem(STORE) || '{}')[key];
    if (old) return {j: old.j, staleAt: old.savedAt};
    throw e;
  }
}

async function open(a) {
  ask = a; dir = a.dir;
  $('start').hidden = true; $('result').hidden = false;
  $('card').innerHTML = '<p class="when">查詢中，請稍等…</p>'; $('when').textContent = ''; say('');
  const s = startPoint();
  try {
    let day = await fetchDay(s.date);
    let list = day.j.trips.map(t => ({...t, date: s.date}));
    let first = list.findIndex(t => toMin(t.start) >= toMin(s.time));
    if (first < 0) {
      const next = addDay(s.date);
      day = await fetchDay(next);
      list = day.j.trips.map(t => ({...t, date: next}));
      first = 0;
    }
    index = Math.max(first, 0);
    data = {list, today: s.today, staleAt: day.staleAt, empty: day.j.empty, nextIndex: index};
    render();
  } catch (e) {
    $('card').innerHTML = `<p class="when">${esc(e.message && e.message.includes('一分鐘') ? e.message : '現在查不到班表，請稍後再按一次。')}</p>`;
  }
}

function render() {
  stopVoice();
  const b = $('banner');
  b.hidden = !data.staleAt;
  if (data.staleAt) b.textContent = '現在連不上網路，下面是 ' + new Date(data.staleAt).toLocaleString('zh-TW', {hour12: false}) + ' 查到的班表。';
  const t = data.list[index];
  if (!t) {
    $('when').textContent = '';
    $('card').innerHTML = `<p class="when">這天查不到可以接上的班次${data.empty?.length ? '（' + esc(data.empty.join('、')) + '沒有資料）' : ''}。</p>`;
    $('earlier').disabled = $('later').disabled = true;
    return;
  }
  const label = index === data.nextIndex ? (index === 0 && t.date !== data.today ? '第一班' : '下一班') : '這一班';
  $('when').textContent = `${dayWord(t.date, data.today)} · ${label}`;
  const steps = t.steps.map((s, i) => `
    <div class="step">
      ${s.wait ? `<div class="wait">⏳ 等 ${s.wait} 分鐘</div>` : ''}
      <div class="t">${s.kind === 'hsr' ? '🚄' : '🚌'} ${esc(s.dep)}</div>
      <div class="what">坐 ${esc(s.no)} ${s.kind === 'hsr' ? '高鐵' : '號公車'}</div>
      <div class="where">${esc(s.fromLabel)} → ${esc(s.toLabel)}（${esc(s.arr)} 到）</div>
      ${i === 0 && s.kind === 'bus' ? '<div class="eta" id="eta"></div>' : ''}
    </div>`).join('');
  const last = t.steps[t.steps.length - 1];
  // 「最快」會混著到南公館和往臺西的車，每班都寫清楚
  const dest = ask.mode === 'fast' ? (t.routeId === route.id ? `<p class="dest ok">✅ 這班到${esc(t.dest)}</p>` : `<p class="dest warn">⚠ 這班往${esc(t.dest)}，不到${esc(route.home)}</p>`) : '';
  $('card').innerHTML = `${dest}<p class="depart">${esc(t.start)} 出發</p>${steps}<div class="arrive">🏁 ${esc(t.end)} 到${esc(last.toLabel)}</div>`;
  $('earlier').disabled = index === 0;
  $('later').disabled = index >= data.list.length - 1;
  loadEta(t);
}

// 第一段是公車、而且 90 分鐘內要出發時，加上即時到站
async function loadEta(t) {
  const s = t.steps[0], now = twNow();
  if (s.kind !== 'bus' || t.date !== now.date) return;
  const left = toMin(s.dep) - toMin(now.time);
  if (left < -10 || left > 90) return;
  try {
    const r = await fetch(`/api/eta?route=${encodeURIComponent(t.routeId || ask.route)}&bus=${encodeURIComponent(s.no)}&stop=${encodeURIComponent(s.from)}`);
    const j = await r.json();
    const hit = (j.list || []).filter(e => e.direction === s.direction && e.seconds != null).sort((a, b) => a.seconds - b.seconds)[0];
    const el = $('eta');
    if (el && hit) el.textContent = `📡 即時：${s.no} 約 ${Math.max(0, Math.round(hit.seconds / 60))} 分鐘後到${s.fromLabel}`;
  } catch (e) { /* 沒有即時資料就只看表定時間 */ }
}

function stopVoice() {
  if (audio) { audio.pause(); audio = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function sayZh() {
  stopVoice();
  const t = data?.list[index]; if (!t) return;
  if (!('speechSynthesis' in window)) { say('這支手機不能用語音。'); return; }
  const text = t.steps.map(s => `${s.fromLabel}，${s.dep}，坐${s.no}${s.kind === 'hsr' ? '高鐵' : '號公車'}。`).join('') + `${t.end}到${t.steps[t.steps.length - 1].toLabel}。`;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-TW'; u.rate = 0.8;
  speechSynthesis.speak(u);
  say('正在用國語說。');
}
function sayTai() {
  stopVoice();
  const t = data?.list[index]; if (!t) return;
  let part = 0;
  const play = () => {
    if (part >= t.steps.length) { say('唸完了。'); return; }
    audio = new Audio(`/api/taigi?route=${encodeURIComponent(ask.route)}&dir=${dir}&date=${t.date}&start=${encodeURIComponent(t.start)}&part=${part}${ask.mode ? '&mode=' + ask.mode + '&dest=' + encodeURIComponent(t.dest) : ''}`);
    audio.playbackRate = 0.9;
    audio.onended = () => { part++; play(); };
    audio.onerror = () => say('台語暫時唸不出來，請按「國語聽」。');
    audio.play().catch(() => say('台語暫時唸不出來，請按「國語聽」。'));
    say(`台語第 ${part + 1} 段，共 ${t.steps.length} 段。`);
  };
  play();
}

function shareLink() { return location.origin + '/?r=' + encodeURIComponent(route.id); }
async function share() {
  const url = shareLink();
  try {
    if (navigator.share) await navigator.share({title: '一鍵搭車', text: `${route.city} ⇄ ${route.home} 坐車`, url});
    else { await navigator.clipboard.writeText(url); say('網址已複製，可以貼給家人。'); }
  } catch (e) { /* 使用者取消分享 */ }
}

$('back').onclick = () => { stopVoice(); $('result').hidden = true; $('start').hidden = false; };
$('earlier').onclick = () => { if (index > 0) { index--; render(); } };
$('later').onclick = () => { if (index < data.list.length - 1) { index++; render(); } };
$('sayZh').onclick = sayZh;
$('sayTai').onclick = sayTai;
$('share').onclick = share;
$('install').onclick = () => $('installDialog').showModal();
$('done').onclick = () => $('installDialog').close();
$('reset').onclick = () => { $('date').value = ''; $('time').value = ''; };
$('routePick').onchange = () => { route = routes.routes.find(r => r.id === $('routePick').value); applyRoute(); };

tick(); setInterval(tick, 30000);
loadRoutes();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
})();
