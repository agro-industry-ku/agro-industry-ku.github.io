const CACHE_NAME = 'green-office-pwa-v185';
const APP_ASSETS = [
  './',
  './index.html',
  './admin.html',
  './green-office-3d.html',
  './green-office-3d.css',
  './go3d-dock.js',
  './config.js',
  './app-core.js',
  './mascot.js',
  './pm.js',
  './ac.js',
  './safety-history.js',
  './nfc.js',
  './styles.css',
  './manifest.json?v=8',
  './manifest-admin.json?v=8',
  './hero-phone.png',
  './hero-phone.jpg',
  './hero-admin.png',
  './hero-admin.jpg',
  './hero-search.jpg',
  './hero-fire.jpg',
  './hero-fhc.jpg',
  './hero-data.png',
  './air-good.png',
  './air-pm25.png',
  './air-rain.png',
  './fire-guide-3d.jpg',
  './fhc-guide-3d.jpg',
  './exit-guide-3d.jpg',
  './hero-exit.jpg'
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

  event.respondWith(
    fetch(req, { cache: 'no-cache' }).then(function (res) {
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

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url && c.url.indexOf('admin.html') >= 0 && 'focus' in c) {
          c.postMessage({ type: 'OPEN_SOS' });
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow('./admin.html');
    })
  );
});
