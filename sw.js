// Service worker: aplikacja działa offline. Strategia "najpierw sieć, potem pamięć",
// więc po każdej zmianie kodu od razu widzisz nową wersję (gdy jest internet).
const CACHE = 'dpd-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Danych z Supabase nie cache'ujemy – tym zajmuje się aplikacja.
  if (url.hostname.endsWith('supabase.co')) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (url.origin === location.origin || url.hostname.includes('jsdelivr') || url.hostname.includes('fonts.'))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
