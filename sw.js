// Service worker: aplikacja działa offline i instaluje się jak aplikacja na telefonie.
// Strategia "najpierw sieć, potem pamięć": z internetem zawsze najnowsza wersja,
// bez internetu ostatnia zapamiętana. Przy instalacji od razu zapamiętujemy cały szkielet aplikacji.
const CACHE = 'dpd-v343';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './icons/icon.svg', './icons/apk-qr.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/db.js', './js/config.js', './js/model.js', './js/ui.js', './js/util.js', './js/charts.js', './js/i18n.js',
  './js/recipes.js', './js/gpx.js', './js/extras.js', './js/backupdir.js', './js/tracks.js', './js/plan.js', './js/views/goals.js', './js/runplan.js', './js/views/notes.js', './js/views/people.js', './js/outfits.js', './js/style.js', './js/clothimg.js', './js/views/wardrobe.js', './js/habitimport.js', './js/views/calendar.js', './js/views/shopping.js', './js/data/es-words.js', './js/vendor/supabase.js',
  './js/views/today.js', './js/views/habits.js', './js/views/sport.js', './js/views/activities.js', './js/views/magic.js',
  './js/views/cooking.js', './js/views/tasks.js', './js/views/language.js', './js/views/geo.js', './js/views/travel.js', './js/views/body.js', './js/views/bodypics.js', './js/stats.js', './js/subs.js', './js/datepicker.js', './js/start.js', './js/native.js', './js/update.js', './js/news.js', './js/newsbar.js', './js/repeat.js', './js/report.js', './js/vacation.js', './js/weather.js', './js/views/insights.js', './js/yearstats.js', './js/views/year.js', './js/views/second.js', './js/views/settings.js', './js/views/admin.js', './js/owner.js', './js/imports.js', './js/music.js', './js/views/music.js', './js/habitexport.js', './js/views/sporthub.js', './js/views/finance.js', './js/fincats.js', './js/finlogic.js', './js/finimport.js',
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
  if (url.hostname.endsWith('supabase.co') || /listenbrainz.org$|archive.org$|coverartarchive.org$/.test(url.hostname)) return;
  // Własne pliki zawsze sprawdzamy na serwerze (no-cache = szybkie "czy się zmieniło?"),
  // żeby po wdrożeniu nowej wersji nie czekać aż wygaśnie pamięć przeglądarki (GitHub Pages: 10 min).
  const own = url.origin === location.origin;
  // Strona startowa aplikacji (./ albo ./index.html) – tylko ją zapamiętujemy jako zapasowy index.html;
  // inne strony (np. privacy.html) nie mogą go nadpisać, bo offline startowałaby zła strona.
  const root = new URL('./', self.registration.scope).pathname;
  const isShell = own && (url.pathname === root || url.pathname === `${root}index.html`);
  e.respondWith(
    fetch(own ? new Request(req, { cache: 'no-cache' }) : req)
      .then((res) => {
        // tylko pełne odpowiedzi 200 (206 z zakresem bajtów nie da się zapisać w cache)
        if (res.status === 200 && res.type !== 'opaque' && (own || /jsdelivr|cdnjs|fonts\.|tile\.openstreetmap/.test(url.hostname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => Promise.all([
            c.put(req, copy.clone()),
            req.mode === 'navigate' && isShell ? c.put('./index.html', copy) : null, // start offline z dowolnego adresu
          ])).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : null))
        .then((r) => r || Response.error())),
  );
});

// ---------- Przypomnienie o nawykach (tło, zainstalowana aplikacja w Chrome/Edge na Androidzie) ----------
// Przeglądarka sama decyduje, jak często budzi service workera (zwykle co kilka godzin),
// więc powiadomienie przychodzi przy pierwszym wybudzeniu po ustawionej godzinie, nie co do minuty.
const idbGet = (id) => new Promise((res) => {
  const o = indexedDB.open('dzien-po-dniu', 1);
  o.onerror = () => res(null);
  o.onsuccess = () => { try { const r = o.result.transaction('records').objectStore('records').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch { res(null); } };
});
const pad2 = (n) => String(n).padStart(2, '0');
async function checkReminder() {
  const s = (await idbGet('settings'))?.data;
  const r = s?.reminder;
  if (!r?.on) return;
  const now = new Date(), d = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const [hh, mm] = (r.time || '21:00').split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm) return;
  const cache = await caches.open('dpd-meta');
  const last = await cache.match('reminder-day');
  if (last && (await last.text()) === d) return; // raz dziennie
  if ((s.vacations || []).some((v) => v.from && v.to && d >= v.from && d <= v.to)) return; // urlop od nawyków
  const day = (await idbGet(`day:${d}`))?.data?.h || {};
  // nawyki z innych zakładek: zrobione, gdy jest wpis z dziś
  const recs = (await idbAll()).filter((x) => !x.deleted && x.data?.date === d);
  const autoDone = (src) => recs.some((x) => (src === 'gym' ? x.kind === 'act' && x.data.plan : src === 'geo' ? x.kind === 'geo' || x.kind === 'find' : src === 'lang' ? x.kind === 'lang' && (Number(x.data.minutes) || x.data.anki || x.data.acts?.length) : x.kind === src));
  const MOD = { run: 'bieganie', ride: 'rower', act: 'aktywnosci', gym: 'aktywnosci', magic: 'magia', meal: 'kuchnia', lang: 'jezyk', geo: 'geo' };
  const modOf = (h) => h.module || (h.type === 'auto' ? MOD[h.source] : null);
  const left = (s.habits || []).filter((h) => h.active && !h.perWeek && (!modOf(h) || s.modules?.[modOf(h)] !== false) && (h.type === 'check' ? !day[h.id] : h.type === 'number' ? !(Number(day[h.id]) >= Number(h.goal || 1)) : h.type === 'auto' ? !autoDone(h.source) : false));
  if (!left.length) return;
  await cache.put('reminder-day', new Response(d));
  await self.registration.showNotification('Day by day', {
    body: (s.lang === 'pl' ? 'Jeszcze do odhaczenia: ' : 'Still to tick off: ') + left.map((h) => h.name).join(', '),
    icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'dpd-reminder',
  });
}
// ---------- Przypomnienie o zadaniach (rano, raz dziennie): zaległe i na dziś ----------
const idbAll = () => new Promise((res) => {
  const o = indexedDB.open('dzien-po-dniu', 1);
  o.onerror = () => res([]);
  o.onsuccess = () => { try { const r = o.result.transaction('records').objectStore('records').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); } catch { res([]); } };
});
async function checkTasks() {
  const s = (await idbGet('settings'))?.data;
  if (!s?.reminder?.tasks || s.modules?.zadania === false) return;
  const now = new Date(), d = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  if (now.getHours() < 8) return;
  const cache = await caches.open('dpd-meta');
  const last = await cache.match('tasks-day');
  if (last && (await last.text()) === d) return;
  const ts = (await idbAll()).filter((r) => r.kind === 'task' && !r.deleted && !r.data?.done && r.data?.due && r.data.due <= d);
  if (!ts.length) return;
  await cache.put('tasks-day', new Response(d));
  const late = ts.filter((r) => r.data.due < d).length, pl = s.lang === 'pl';
  await self.registration.showNotification('Day by day', {
    body: (pl ? `Zadania na dziś${late ? ` (zaległe: ${late})` : ''}: ` : `Tasks for today${late ? ` (${late} overdue)` : ''}: `) + ts.slice(0, 5).map((r) => r.data.title).join(', ') + (ts.length > 5 ? '…' : ''),
    icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'dpd-tasks',
  });
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'dpd-reminder') e.waitUntil(Promise.all([checkReminder(), checkTasks()])); });
self.addEventListener('message', (e) => { if (e.data === 'check-reminder') e.waitUntil(Promise.all([checkReminder(), checkTasks()])); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.tag === 'dpd-tasks' ? './#/zadania' : './#/dzis'; e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? (cs[0].navigate?.(url), cs[0].focus()) : self.clients.openWindow(url))));
});
