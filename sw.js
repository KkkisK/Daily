/* Offline app shell. Version update forces precache of newest published files. */
const CACHE_NAME='slowday-shell-v1.5.1-20261201';
const ASSETS=['./','./index.html','./styles.css','./app.js','./db.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(ASSETS.map(p=>new URL(p,self.registration.scope)))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('slowday-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
 event.respondWith(fetch(req).then(res=>{
  if(res.ok){const copy=res.clone();event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.put(req,copy)).catch(()=>{}));}
  return res;
 }).catch(async()=>{const match=await caches.match(req);if(match)return match;if(req.mode==='navigate'){const shell=await caches.match(new URL('./index.html',self.registration.scope));if(shell)return shell;}return Response.error();}));
});
