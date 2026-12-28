'use strict';

const cacheName='ridge-ride-shell-route-page-1';
const base=new URL('./',self.registration.scope);
const index=new URL('index.html',base).href;
// Chrome refuses to show a page whose stored copy came through a redirect (it reports ERR_FAILED),
// so anything handed back for a page load is re-wrapped as a plain response first.
async function clean(response){
  if(!response || !response.redirected)return response;
  return new Response(await response.blob(),{status:response.status,statusText:response.statusText,headers:response.headers});
}
async function precache(){
  const page=await fetch(index,{cache:'reload'});
  if(!page.ok)throw new Error('Ridge Ride page unavailable');
  const cache=await caches.open(cacheName);
  const matches=(await page.clone().text()).matchAll(/(?:src|href)="([^"]+\.(?:css|js|webp|webmanifest)(?:\?[^"]*)?)"/g);
  const files=[...matches].map(match=>match[1]).concat(...['seminole','granite','granite-city','clermont-hills','st-johns','enterprise','lake-mary','cross-seminole','cocoa-beach','space-coast','climbs','gpx'].map(n=>'home-img/'+n+'.webp'),'vendor/garmin-fit.min.js','earth-debary.js?v=world-3');
  const urls=[...new Set(files.map(file=>new URL(file,base)).filter(url=>url.origin===base.origin).map(url=>url.href))];
  await cache.addAll(urls);
  await cache.put(index,await clean(page));
  await self.skipWaiting();
}
self.addEventListener('install',event=>event.waitUntil(precache()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(name=>name.startsWith('ridge-ride-shell-') && name!==cacheName).map(name=>caches.delete(name)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET' || !url.href.startsWith(base.href))return;
  if(/^(?:central-florida\/(?:[-_\d]+\.json\.gz|index\.json|streets-v1\.json\.gz)|terrain\/\d+_\d+\.png)$/.test(url.href.slice(base.href.length))){
    event.respondWith((async()=>{
      const cache=await caches.open(cacheName+'-maps');
      try{
        const response=await fetch(request);
        if(response.ok){
          await cache.put(request,response.clone());
          const entries=await cache.keys();
          for(const stale of entries.slice(0,Math.max(0,entries.length-90)))await cache.delete(stale);
        }
        return response;
      }catch{return await cache.match(request) ?? Response.error();}
    })());
    return;
  }
  const navigation=request.mode==='navigate' && [base.pathname,new URL(index).pathname].includes(url.pathname);
  if(!navigation && !/\.(js|css|webp|webmanifest)$/.test(url.pathname))return;
  event.respondWith((async()=>{
    try{
      // Requests go out exactly as the browser sent them. Rebuilding them with extra options broke
      // Chrome (ERR_FAILED) and the Android app (no styles or pictures). Every file already has a
      // ?v= version in its address, so a new upload is fetched fresh anyway.
      const response=await fetch(request);
      if(navigation && response.type==='opaqueredirect')return response;
      if(response.ok || !navigation && response.status!==404 && response.status<500)return navigation ? clean(response) : response;
    }catch{}
    const cache=await caches.open(cacheName);
    const cached=await cache.match(navigation ? index : request);
    if(cached)return navigation ? clean(cached) : cached;
    if(!navigation)return Response.error();
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <meta name="theme-color" content="#142219"><title>Ridge Ride</title>
      <style>body{margin:0;display:grid;min-height:100vh;place-items:center;background:#0b1210;color:#f0f6ee;font:1rem system-ui}
      main{padding:1.5rem;max-width:27rem}a{display:inline-block;padding:.8rem 1.1rem;background:#cfff59;color:#142219;border-radius:.5rem;font-weight:700}</style>
      <main><h1>Ridge Ride is temporarily unavailable</h1><p>Check your internet connection and try opening Ridge Ride again.</p>
      <a href="${url.searchParams.get('android-safe')==='1' ? './?android-app=1&amp;android-safe=1' : './?android-app=1'}">Try again</a></main></html>`,
      {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  })());
});
