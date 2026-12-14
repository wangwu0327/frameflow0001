/* Client-side only. Receives Android share intents into IndexedDB, no upload. */
const CACHE = 'frameflow-shell-v1';
const FILES = ['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
const DB_NAME='frameflow-db', DB_VERSION=1;
function dbOpen(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});if(!d.objectStoreNames.contains('inbox'))d.createObjectStore('inbox',{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function storeInbox(value){return dbOpen().then(db=>new Promise((resolve,reject)=>{const tx=db.transaction('inbox','readwrite');tx.objectStore('inbox').put(value);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);}));}
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{const names=await caches.keys();await Promise.all(names.filter(name=>name.startsWith('frameflow-shell-')&&name!==CACHE).map(name=>caches.delete(name)));await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method==='POST'&&url.pathname.endsWith('/share-target')){
  event.respondWith((async()=>{
   try{
    const data=await event.request.formData();
    const image=data.get('image');
    if(image && !(image instanceof Blob)) throw new Error('图片格式错误');
    if(image && (image.size>12*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(image.type))) throw new Error('图片不支持或超过12MB');
    await storeInbox({id:crypto.randomUUID(), image:image||null, text:String(data.get('text')||''),title:String(data.get('title')||''), receivedAt:Date.now()});
    return Response.redirect(new URL('./?received=1',self.registration.scope),303);
   }catch(err){return new Response('分享接收失败：'+String(err),{status:400,headers:{'content-type':'text/plain;charset=utf-8'}});}
  })());return;
 }
 if(event.request.method==='GET'&&url.origin===self.location.origin){
  event.respondWith((async()=>{try{const res=await fetch(event.request);if(res.ok && url.pathname.match(/(?:\/|\.html|\.css|\.js|\.webmanifest|\.png)$/)){const cache=await caches.open(CACHE);cache.put(event.request,res.clone());}return res;}catch(e){return await caches.match(event.request)||await caches.match('./index.html')||Response.error();}})());
 }
});
