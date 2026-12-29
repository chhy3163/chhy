// 八一班相册加速：把公开照片缓存在浏览器里，第二次打开秒出
const CACHE = 'bayan-photo-v1';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => k.indexOf('bayan-photo-') === 0 && k !== CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // 只接管 <img> 的加载；JS fetch 下载原图保持走网络（避免拿到 opaque 响应）
  if (req.destination !== 'image') return;
  if (req.url.indexOf('/storage/v1/object/public/photos/') === -1) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreVary: true });
    const net = fetch(req).then(resp => {
      if (resp && (resp.status === 200 || resp.type === 'opaque')) {
        cache.put(req, resp.clone()).catch(() => {});
      }
      return resp;
    });
    if (cached) {
      event.waitUntil(net.catch(() => {}));
      return cached;
    }
    try {
      return await net;
    } catch (e) {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
