// 联网时取最新版本，断网时用缓存。账目不经过这里。
const CACHE='jizhang-1',FILES=['./','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('jizhang-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  const nav=e.request.mode==='navigate',key=nav?'./':e.request;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const r=await fetch(e.request,{signal:AbortSignal.timeout(4000)});
      if(r.ok)await cache.put(key,r.clone());
      return r;
    }catch{return await cache.match(key)||Response.error()}
  })());
});
