/* FRAMEFLOW V1.2 — Android share POST interceptor, GitHub Pages safe.
 * Keep DB_NAME, DB_VERSION and object-store schema compatible with V1.1.
 */
const CACHE = 'frameflow-shell-v1-sharefix-3';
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
        const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];
        const files = [];
        const fields = [];
        for (const [key, value] of data.entries()) {
          if (value instanceof Blob) {
            files.push({key, value});
            fields.push({key, kind:'file', type:value.type || '(empty)', size:value.size});
          } else {
            fields.push({key, kind:'text', chars:String(value).length});
          }
        }
        // Android apps are free to send attachment names other than our expected "image".
        const imageItem = files.find(({value}) => imageTypes.includes(value.type) && value.size > 0)
          || files.find(({value}) => value.size > 0 && /\.(png|jpe?g|webp)$/i.test(value.name || ''));
        let image = imageItem?.value || null;
        if (image && image.size > 12 * 1024 * 1024) image = null;
        const rawText = String(data.get('text') || '');
        const rawUrl = String(data.get('url') || '');
        const rawTitle = String(data.get('title') || '');
        // Some Android shares put a URL in text rather than the manifest's url field.
        const maybeUrl = rawUrl || (rawText.trim().match(/^https?:\/\/\S+$/i)?.[0] || '');
        const entry = {
          id: self.crypto.randomUUID(),
          image, text:rawText, title:rawTitle, url:maybeUrl,
          receivedAt:Date.now(),
          diagnostic: {fields, hasImage:Boolean(image),
            note: image ? '已收到图片文件' : '未找到可识别的图片文件（可能是分享链接、附件类型或字段不兼容）'}
        };
        await saveIncoming(entry);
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
