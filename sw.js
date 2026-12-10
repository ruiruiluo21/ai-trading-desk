/* ==========================================================================
 * sw.js — A股工作台 Service Worker
 *   - 预缓存应用壳（离线也能打开）
 *   - 导航：network-first，失败回退缓存的 index.html
 *   - 静态资源：stale-while-revalidate（先给缓存保证秒开，同时后台拉新版更新缓存）
 *   - /api/*：透传网络，不缓存（live.js 拉取失败会自动回退模拟数据）
 *
 * 为什么不是 cache-first：fix 固定缓存名 + cache-first 会让已安装的 PWA
 * **永远**拿不到新代码（改了 app.js 也白改）。改用 SWR 后，首次可能仍是旧版，
 * 但下一次刷新必定是新版，且离线能力完全保留。
 * 每次改动前端资源时，请把 CACHE 的版本号 +1。
 * ========================================================================== */
'use strict';
const CACHE = 'atd-shell-v4';
const SHELL = [
  '/', '/index.html', '/styles.css',
  '/data.js', '/local.js', '/live.js', '/app.js',
  '/manifest.json', '/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) =>
      Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // 跨域（如 Google Fonts）不拦截
  if (url.pathname.startsWith('/api/')) return;          // 实时数据走网络，不缓存

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('/index.html', cp)); return r; })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((r) => {
        if (r.ok && r.type === 'basic') {
          const cp = r.clone();
          caches.open(CACHE).then((c) => c.put(req, cp));
        }
        return r;
      }).catch(() => cached || caches.match('/index.html'));
      return cached || network;      // 有缓存先秒开，同时后台拉新版更新缓存
    })
  );
});
