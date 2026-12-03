/* Offline shell: revisioned asset URLs and fresh precache on installation. */
const CACHE_NAME='slowday-shell-v2.2.2-20261203';
const ASSETS=['./','./index.html','./styles.css','./app.js','./db.js','./styles.css?v=2.2.2','./app.js?v=2.2.2','./db.js?v=2.2.2','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(ASSETS.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('slowday-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME);
  try{
   const res=await fetch(req,{cache:'no-cache'});
   if(res.ok)await cache.put(req,res.clone()).catch(()=>{});
   return res;
  }catch(_){
   const match=await cache.match(req);if(match)return match;
   if(req.mode==='navigate'){const shell=await cache.match(new URL('./index.html',self.registration.scope));if(shell)return shell;}
   return Response.error();
  }
 })());
});
