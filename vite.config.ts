import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** public/ 에 있어 번들에 잡히지 않지만 오프라인에 필요한 파일 */
const STATIC_PRECACHE = [
  './', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './maskable-192.png', './maskable-512.png', './apple-touch-icon.png', './fonts/pretendard.css',
];

/** 빌드 결과물 목록을 담은 서비스 워커를 만든다 — 한 번 방문하면 오프라인에서도 실행된다 */
function pwaPlugin(): Plugin {
  return {
    name: 'dreamtown-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const precache = [...new Set([...Object.keys(bundle).map((f) => `./${f}`), ...STATIC_PRECACHE])];
      const version = Date.now().toString(36);
      const sw = `/* 빌드 때 자동 생성 */
const CACHE = 'dreamtown-${version}';
const FONT_CACHE = 'dreamtown-fonts-v1';
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new URL(p, self.registration.scope).href)))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('dreamtown-') && k !== CACHE && k !== FONT_CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 글꼴 조각은 바뀌지 않는다 — 처음 쓸 때 저장해 두고 계속 쓴다 */
  if (url.pathname.endsWith('.woff2')) {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  /* 캐시 먼저, 뒤에서 조용히 갱신 */
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) {
      fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); }).catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const fallback = await cache.match(new URL('./index.html', self.registration.scope).href);
        if (fallback) return fallback;
      }
      throw err;
    }
  })());
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

/* base 를 상대 경로로 둬서 GitHub Pages 의 /dream-town/ 아래에서도 그대로 동작한다 */
export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? './' : '/',
  plugins: [react(), pwaPlugin()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1000 },
}));
