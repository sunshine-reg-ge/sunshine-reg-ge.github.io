'use strict';
// Only the app document is cached. Weather requests and visitor settings are untouched.
const SHELL_CACHE='sunshine-regge-valid-app-v1';
const SHELL_URL=new URL('index.html',self.registration.scope).href;
const ROOT_URL=new URL('./',self.registration.scope).href;
let shellRefresh=null;

function shellBuild(html){
 const match=html.match(/<meta\s+name="sunshine-build"\s+content="([-a-zA-Z0-9_.]{1,80})"\s*\/?\s*>/i);
 return match&&html.includes('id="app-shell"')&&html.includes('id="intro"')&&html.includes('class="weather-app"')&&/<\/html>\s*$/i.test(html)?match[1]:null;
}
async function informClients(build){
 const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 for(const client of clients)client.postMessage({type:'SUNSHINE_VALID_APP_UPDATED',build});
}
function refreshValidShell(){
 if(shellRefresh)return shellRefresh;
 shellRefresh=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const url=new URL(SHELL_URL);url.searchParams.set('_shell_refresh',String(Date.now()));
   const response=await fetch(url.href,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
   if(!response.ok||response.redirected)throw new Error('No valid app response');
   const html=await response.text(),build=shellBuild(html);
   if(!build)throw new Error('Incomplete app or replacement page');
   const cache=await caches.open(SHELL_CACHE),old=await cache.match(SHELL_URL);
   const oldBuild=old?shellBuild(await old.text()):null;
   // The old entry remains intact unless the entire replacement was validated.
   const headers=new Headers(response.headers);
   headers.set('Content-Type','text/html; charset=utf-8');headers.set('Cache-Control','no-store');
   headers.delete('Content-Length');headers.delete('Content-Encoding');
   const saved=new Response(html,{status:200,headers});
   await cache.put(SHELL_URL,saved.clone());
   if(oldBuild&&oldBuild!==build)await informClients(build);
   return saved;
  }finally{clearTimeout(timeout)}
 })().finally(()=>{shellRefresh=null});
 return shellRefresh;
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{await refreshValidShell();await self.skipWaiting()})());
});
self.addEventListener('activate',event=>{
 // Never delete the last valid app or any unrelated cache or localStorage entries.
 event.waitUntil(self.clients.claim());
});
async function appNavigation(event,refresh){
 const cache=await caches.open(SHELL_CACHE),previous=await cache.match(SHELL_URL);
 if(previous&&shellBuild(await previous.clone().text()))return previous;
 const fresh=await refresh;
 return fresh||Response.error();
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url),root=new URL(ROOT_URL);
 if(event.request.method!=='GET'||event.request.mode!=='navigate'||url.origin!==root.origin||![root.pathname,new URL(SHELL_URL).pathname].includes(url.pathname))return;
 const refresh=refreshValidShell().catch(()=>null);
 event.waitUntil(refresh);
 event.respondWith(appNavigation(event,refresh));
});
