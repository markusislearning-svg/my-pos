const CACHE="my-pos-shell-v2";
const SHELL=["./","./index.html","./styles.css","./app.js","./manifest.webmanifest","./icon.svg","https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(async c=>{
  await Promise.all(SHELL.map(async url=>{try{await c.add(url)}catch(err){console.warn("Could not cache",url)}}));
})));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET") return;
  if(u.origin!==location.origin && u.href!=="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2") return;
  e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{
    if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}
    return r;
  }).catch(()=>caches.match("./index.html"))));
});