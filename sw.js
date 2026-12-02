const V='calicatas-v1.1';
const SHELL=['./','index.html','app.js','leaflet.js','leaflet.css','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!=V&&k!='tiles').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!='GET')return;
  if(u.hostname=='server.arcgisonline.com'){
    e.respondWith(caches.open('tiles').then(async c=>{const hit=await c.match(e.request.url);if(hit)return hit;
      try{const r=await fetch(e.request.url,{mode:'no-cors'});c.put(e.request.url,r.clone());return r}catch(err){return new Response('',{status:504})}}));return;
  }
  if(u.origin==location.origin){
    e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(hit=>hit||fetch(e.request).then(r=>{if(r.ok){const cl=r.clone();caches.open(V).then(c=>c.put(e.request,cl))}return r}).catch(()=>e.request.mode=='navigate'?caches.match('index.html'):Response.error())));
  }
});
