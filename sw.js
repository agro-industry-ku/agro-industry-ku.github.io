const CACHE_NAME = 'green-office-pwa-v2';
const APP_ASSETS = [
  './',
  './index.html',
  './admin.html',
  './config.js',
  './app-core.js',
  './mascot.js',
  './styles.css',
  './manifest.json',
  './manifest-admin.json',
  './hero-phone.png',
  './hero-phone.jpg',
  './hero-admin.png',
  './hero-admin.jpg',
  './hero-search.jpg',
  './hero-fire.jpg',
  './fire-guide-3d.jpg'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        APP_ASSETS.map(function (url) {
          return cache.add(url).catch(function () {});
        })
      );
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = req.url || '';
  if (url.indexOf('script.google.com') >= 0 || url.indexOf('script.googleusercontent.com') >= 0) return;

  var isImg = /\.(png|jpe?g|webp|svg|gif)(\?|$)/i.test(url);
  if (isImg) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res && res.status === 200) {
            var cp = res.clone();
            caches.open(CACHE_NAME).then(function (c) { c.put(req, cp); });
          }
          return res;
        }).catch(function () { return cached; });
      })
    );
    return;
  }

  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200 && url.indexOf(self.location.origin) === 0) {
        var cp = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(req, cp); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (cached) {
        return cached || caches.match('./index.html');
      });
    })
  );
});
