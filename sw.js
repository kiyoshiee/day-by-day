// Service worker: aplikacja działa offline i instaluje się jak aplikacja na telefonie.
// Strategia "najpierw sieć, potem pamięć": z internetem zawsze najnowsza wersja,
// bez internetu ostatnia zapamiętana. Przy instalacji od razu zapamiętujemy cały szkielet aplikacji.
const CACHE = 'dpd-v3';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/db.js', './js/config.js', './js/model.js', './js/ui.js', './js/util.js', './js/charts.js', './js/i18n.js',
  './js/recipes.js', './js/gpx.js', './js/data/es-words.js', './js/vendor/supabase.js',
  './js/views/today.js', './js/views/habits.js', './js/views/sport.js', './js/views/activities.js', './js/views/magic.js',
  './js/views/cooking.js', './js/views/tasks.js', './js/views/language.js', './js/views/geo.js', './js/views/second.js', './js/views/settings.js',
];

self.addEventListener('install', (e) => {
  // Każdy plik osobno: brak jednego nie psuje instalacji całości.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'no-cache' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('dpd-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Danych z Supabase nie cache'ujemy – tym zajmuje się aplikacja (IndexedDB).
  if (url.hostname.endsWith('supabase.co')) return;
  // Własne pliki zawsze sprawdzamy na serwerze (no-cache = szybkie "czy się zmieniło?"),
  // żeby po wdrożeniu nowej wersji nie czekać aż wygaśnie pamięć przeglądarki (GitHub Pages: 10 min).
  const own = url.origin === location.origin;
  e.respondWith(
    fetch(own ? new Request(req, { cache: 'no-cache' }) : req)
      .then((res) => {
        if (res.ok && (own || /jsdelivr|cdnjs|fonts\.|tile\.openstreetmap/.test(url.hostname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => {
            c.put(req, copy.clone());
            if (req.mode === 'navigate') c.put('./index.html', copy); // start offline z dowolnego adresu
          });
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
