/* FRAMEFLOW V1.2 — Android share POST interceptor, GitHub Pages safe.
 * Keep DB_NAME, DB_VERSION and object-store schema compatible with V1.1.
 */
const CACHE = 'frameflow-shell-v1-sharefix-2';
const FILES = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest'];
const DB_NAME = 'frameflow-db';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', {keyPath: 'id'});
      if (!db.objectStoreNames.contains('inbox')) db.createObjectStore('inbox', {keyPath: 'id'});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveIncoming(entry) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('inbox', 'readwrite');
      tx.objectStore('inbox').put(entry);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

self.addEventListener('install', (event) => {
  // Precache only essential files: an optional missing icon must not block activation.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('frameflow-shell-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  const handlerPath = scopePath + 'share-target';

  if (url.pathname === handlerPath && event.request.method === 'POST') {
    // respondWith MUST be called synchronously, before any await.
    event.respondWith((async () => {
      if (url.searchParams.has('probe')) {
        return new Response(JSON.stringify({ok: true, intercepted: true, version: CACHE}), {
          status: 200, headers: {'Content-Type': 'application/json; charset=utf-8'}
        });
      }
      try {
        const data = await event.request.formData();
        const file = data.get('image');
        if (!(file instanceof Blob) || !file.size) throw new Error('没有收到图片文件；目标App可能分享了链接而非图片');
        if (file.size > 12 * 1024 * 1024) throw new Error('图片超过12MB');
        if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('不支持图片类型: ' + file.type);
        await saveIncoming({
          id: self.crypto.randomUUID(),
          image: file,
          text: String(data.get('text') || ''),
          title: String(data.get('title') || ''),
          receivedAt: Date.now()
        });
        return Response.redirect(new URL('./?received=1', self.registration.scope).href, 303);
      } catch (err) {
        return new Response('FRAMEFLOW接收失败：' + (err.message || String(err)), {
          status: 400, headers: {'Content-Type':'text/plain; charset=utf-8'}
        });
      }
    })());
    return;
  }

  // Fast, safe test endpoint for same-origin GET. No private media is exposed.
  if (url.pathname === scopePath + 'share-status' && event.request.method === 'GET') {
    event.respondWith(new Response(JSON.stringify({ok:true,workerControlled:true,version:CACHE}), {
      status:200, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
    }));
    return;
  }

  if (event.request.method === 'GET') {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (response.ok && /(?:\/|\.html|\.css|\.js|\.webmanifest|\.png)$/.test(url.pathname)) {
          const cache = await caches.open(CACHE);
          cache.put(event.request, response.clone()).catch(() => {});
        }
        return response;
      } catch (_) {
        return (await caches.match(event.request)) || (event.request.mode === 'navigate' ? await caches.match('./index.html') : undefined) || Response.error();
      }
    })());
  }
});
