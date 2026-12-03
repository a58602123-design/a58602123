const CACHE='family-trip-v5';
const ASSETS=['/','/index.html','/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/app.css?v=3','/app.js?v=4'];
// 網路優先、離線才用快取。/api/ 不快取：離線時由頁面顯示「這是幾點查到的」舊班表。
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
 e.respondWith(fetch(e.request).then(r=>{
  if(r.ok&&ASSETS.includes(u.pathname+u.search))caches.open(CACHE).then(c=>c.put(e.request,r.clone()));
  return r;
 }).catch(()=>caches.match(e.request,{ignoreSearch:u.pathname==='/'})));
});
