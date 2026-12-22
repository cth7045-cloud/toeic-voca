// 한 번 열어 본 뒤에는 인터넷이 없어도 앱 전체가 열리게 한다.
const CACHE_NAME = 'lexikon-voca-v7';
const SHELL = '/';
const PRECACHE = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/fonts/lexikon-sans.woff2',
  '/fonts/lexikon-serif.woff2',
  '/data/voca_index.json',
  '/data/voca_words.json',
];
const NAV_TIMEOUT_MS = 2500;

/** 첫 화면과, 그 안에서 부르는 프로그램·모양 파일(/assets/...)까지 함께 저장한다 */
async function saveShell(cache, res) {
  const html = await res.clone().text();
  const assets = [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [])];
  const missing = [];
  for (const url of assets) if (!(await cache.match(url))) missing.push(url);
  await cache.addAll(missing);
  await cache.put(SHELL, res);
  // 예전 배포의 파일은 지운다
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/assets/') && !assets.includes(path)) await cache.delete(req);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
      const res = await fetch(new Request(SHELL, { cache: 'reload' }));
      if (!res.ok) throw new Error('첫 화면을 받지 못함');
      await saveShell(cache, res);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** 화면 열기: 새 버전을 먼저 찾되, 연결이 느리거나 끊겨 있으면 저장해 둔 화면을 바로 연다 */
async function openPage(event) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(SHELL);
  const fresh = fetch(event.request);
  event.waitUntil(
    fresh
      .then((res) => {
        const isPage = (res.headers.get('content-type') || '').includes('text/html');
        return res.ok && isPage ? saveShell(cache, res.clone()) : undefined;
      })
      .catch(() => {}),
  );
  if (!saved) return fresh;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), NAV_TIMEOUT_MS));
  return Promise.race([fresh.then((res) => (res.ok ? res : saved)).catch(() => saved), timeout]);
}

/** 단어 데이터: 저장해 둔 것을 바로 쓰고, 새것은 뒤에서 받아 다음에 쓴다 */
async function openData(event) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(event.request);
  const fresh = fetch(event.request).then(async (res) => {
    if (res.ok) await cache.put(event.request, res.clone());
    return res;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

async function openFile(event) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(event.request);
  if (saved) return saved;
  const res = await fetch(event.request);
  if (res.ok) event.waitUntil(cache.put(event.request, res.clone()));
  return res;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') event.respondWith(openPage(event));
  else if (url.pathname.startsWith('/data/')) event.respondWith(openData(event));
  else event.respondWith(openFile(event));
});
