// 八一班加速：缓存页面、脚本和公开照片
// - 页面/脚本：先用缓存秒开，同时后台更新（stale-while-revalidate）
// - 照片：Cache First，第二次起不再走网络
const PAGE_CACHE = 'bayan-page-v1';
const PHOTO_CACHE = 'bayan-photo-v1';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => k.indexOf('bayan-') === 0 && k !== PAGE_CACHE && k !== PHOTO_CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function swr(event, req, cacheName) {
  return (async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(req);
    const net = fetch(req).then(resp => {
      if (resp && resp.ok) {
        cache.put(req, resp.clone()).catch(() => {});
      }
      return resp;
    });
    if (hit) {
      event.waitUntil(net.catch(() => {}));
      return hit;
    }
    return net;
  })();
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  // 页面导航：缓存秒开，后台更新
  if (req.mode === 'navigate') {
    event.respondWith(swr(event, req, PAGE_CACHE));
    return;
  }

  // 自托管 supabase 脚本
  if (url.indexOf('/supabase-js.min.js') !== -1) {
    event.respondWith(swr(event, req, PAGE_CACHE));
    return;
  }

  // 只缓存 <img> 的公开照片请求；JS fetch 下载原图保持走网络（避免拿到 opaque 响应）
  if (req.destination === 'image' && url.indexOf('/storage/v1/object/public/photos/') !== -1) {
    event.respondWith((async () => {
      const cache = await caches.open(PHOTO_CACHE);
      const hit = await cache.match(req, { ignoreVary: true });
      const net = fetch(req).then(resp => {
        if (resp && (resp.status === 200 || resp.type === 'opaque')) {
          cache.put(req, resp.clone()).catch(() => {});
        }
        return resp;
      });
      if (hit) {
        event.waitUntil(net.catch(() => {}));
        return hit;
      }
      try {
        return await net;
      } catch (e) {
        return new Response('', { status: 504, statusText: 'offline' });
      }
    })());
  }
});
