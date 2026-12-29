// 저장해 둔 파일로 바로 연다(네트워크를 기다리지 않음).
// 앱을 고쳐 배포할 때는 아래 버전을 올려야 폰에 새 파일이 전달된다. 새 버전이 준비되면 앱이 새로고침을 권한다.
const CACHE = 'layover-v27';
// Pretendard는 쓰는 글자 조각만 내려받아 따로 보관한다. 앱 버전이 올라가도 다시 받지 않는다.
const FONTS = 'es-font-pretendard-1.3.9';
const FONT_URL = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'film.js', 'renderer.js', 'stamp.js', 'presets.js', 'level.js', 'darkroom.js', 'motion.js', 'roll.js', 'start.js', 'landing.js', 'landing.css',
  'fonts/board.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // 같은 주소(github.io)를 쓰는 다른 앱의 캐시는 건드리지 않는다.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(layover|eternal-sunshine)-/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && e.request.url.startsWith(FONT_URL)) {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(e.request.url);
      if (hit) return hit;
      const res = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' });
      if (res.ok) e.waitUntil(c.put(e.request.url, res.clone()));
      return res;
    }));
    return;
  }
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
