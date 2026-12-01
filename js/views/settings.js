// Widok "Ustawienia": synchronizacja (Supabase), lista nawyków, wygląd, kopia zapasowa.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills } from '../ui.js';
import { esc, num, today } from '../util.js';
import { GITHUB_REPO, SUPABASE_URL } from '../config.js';

function syncCard() {
  const s = db.sync;
  if (!db.hasRemoteConfig()) {
    return `<section class="card"><h2>${icon('sync', 20)} Synchronizacja</h2>
      <p>Teraz dane są zapisane <b>tylko w tej przeglądarce</b>. Żeby mieć je na telefonie i komputerze naraz (i mieć kopię w chmurze), podłącz darmowy projekt Supabase. Instrukcja jest w pliku <code>README.md</code>.</p>
      <form class="form" data-form="sbcfg">
        <label>Project URL<input name="url" placeholder="https://xxxx.supabase.co" required></label>
        <label>Klucz anon / publishable<input name="key" placeholder="eyJhbGciOi… albo sb_publishable_…" required></label>
        <div class="form-actions"><button class="btn">Połącz</button></div>
      </form></section>`;
  }
  if (!s.user) {
    return `<section class="card"><h2>${icon('sync', 20)} Synchronizacja</h2>
      <p>Supabase jest podłączony. Zaloguj się. Przy pierwszym razie kliknij „Załóż konto”, potem już tylko logowanie.</p>
      <form class="form" data-form="login">
        <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Hasło<input name="password" type="password" autocomplete="current-password" minlength="6" required></label>
        <div class="form-actions"><button type="button" class="btn ghost" data-action="signup">Załóż konto</button><button class="btn">Zaloguj</button></div>
      </form>
      <button class="link-btn muted small" data-action="sb-reset">Zmień projekt Supabase</button></section>`;
  }
  const status = { ok: 'Wszystko zsynchronizowane', syncing: 'Synchronizuję…', error: 'Błąd: ' + (s.error || ''), offline: 'Brak internetu, zsynchronizuję później', idle: 'Połączono' }[s.status];
  return `<section class="card"><h2>${icon('sync', 20)} Synchronizacja</h2>
    <p>Zalogowano jako <b>${esc(s.user.email)}</b>.</p>
    <p class="muted">${esc(status)}${s.lastSync ? ` · ostatnio ${new Date(s.lastSync).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : ''}${s.pending ? ` · plików w kolejce: ${s.pending}` : ''}</p>
    <div class="form-actions left"><button class="btn" data-action="sync">${icon('sync', 16)} Synchronizuj teraz</button><button class="btn ghost" data-action="logout">Wyloguj</button></div>
  </section>`;
}

const TAB_DESC = { dzis: 'podsumowanie dnia, szybkie odhaczanie', nawyki: 'siatka miesiąca, mapa roku, statystyki' };

function modulesCard() {
  const s = M.settings();
  const order = M.tabOrder(s);
  return `<section class="card"><h2>Zakładki i moduły</h2>
    <p class="muted small">Nazwa: wpisz własną (puste = domyślna). Strzałki zmieniają kolejność w menu; na telefonie pierwsze 4 włączone są na dolnym pasku. Wyłączony moduł znika z menu i z nawyków, ale dane zostają.</p>
    <ul class="habit-edit-list tabs-edit">${order.map((k, i) => { const m = M.MODULES[k]; const off = m && s.modules[k] === false; return `<li class="${off ? 'off' : ''}">
      <span class="he-name"><input class="name-input" data-action="tab-name" data-key="${k}" value="${esc(s.names?.[k] || '')}" placeholder="${esc(M.TABS[k])}" aria-label="Nazwa zakładki ${esc(M.TABS[k])}" maxlength="24"><small class="muted">${esc(m ? m.desc : TAB_DESC[k] || '')}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="tab-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="W górę">▲</button>
        <button class="icon-btn sm" data-action="tab-down" data-i="${i}" ${i === order.length - 1 ? 'disabled' : ''} aria-label="W dół">▼</button>
        ${m ? `<label class="switch" title="Włączony"><input type="checkbox" data-action="module" data-key="${k}" ${off ? '' : 'checked'}><span></span></label>` : '<span class="switch-ph"></span>'}
      </span></li>`; }).join('')}</ul></section>`;
}

function aboutCard() {
  const gh = `https://github.com/${GITHUB_REPO}`;
  const sbRef = (SUPABASE_URL.match(/https:\/\/([^.]+)\./) || [])[1];
  const sb = sbRef ? `https://supabase.com/dashboard/project/${sbRef}` : 'https://supabase.com/dashboard';
  const file = (p) => `${gh}/blob/main/${p}`;
  const L = (href, text, sub) => `<a class="about-link" href="${href}" target="_blank" rel="noopener"><b>${text}</b><small class="muted">${sub}</small></a>`;
  return `<section class="card about"><h2>O aplikacji</h2>
    <p class="muted">„Dzień po dniu”: Twój prywatny tracker. Działa offline, dane są Twoje. Strona to zwykłe pliki w repozytorium na GitHubie; po każdej zmianie w kodzie GitHub Pages publikuje nową wersję w ok. minutę. Wpisów w bazie: <b>${db.allRecords().length}</b>.</p>
    <div class="about-cols">
      <div><h4>GitHub (kod i strona)</h4>
        ${L(gh, 'Repozytorium', 'cały kod, historia zmian')}
        ${L(`https://github.dev/${GITHUB_REPO}`, 'Edytor w przeglądarce', 'zmiany bez instalowania czegokolwiek (klawisz . w repo)')}
        ${L(`${gh}/settings/pages`, 'Ustawienia GitHub Pages', 'adres strony, publikacja')}
        ${L(`${gh}/actions`, 'Publikacje (Actions)', 'czy nowa wersja już wyszła')}</div>
      <div><h4>Supabase (dane i logowanie)</h4>
        ${L(`${sb}/editor`, 'Tabela z danymi', 'wszystkie wpisy (records)')}
        ${L(`${sb}/storage/buckets`, 'Pliki', 'zdjęcia dań i klatki sekundy (media)')}
        ${L(`${sb}/auth/users`, 'Użytkownicy', 'konto, reset hasła')}
        ${L(`${sb}/auth/providers`, 'Logowanie', 'rejestracja nowych kont jest wyłączona')}</div>
      <div><h4>Co gdzie zmieniać w kodzie</h4>
        ${L(file('css/style.css'), 'css/style.css', 'kolory, czcionki, wygląd (zmienne na górze)')}
        ${L(file('js/model.js'), 'js/model.js', 'domyślne nawyki, moduły, liczenie %')}
        ${L(`${gh}/tree/main/js/views`, 'js/views/', 'każda zakładka to osobny plik')}
        ${L(file('README.md'), 'README.md', 'instrukcja: hosting, Supabase, kopia')}</div>
    </div></section>`;
}

function habitsCard() {
  const s0 = M.settings();
  const hs = s0.habits;
  return `<section class="card"><div class="row-between"><h2>Nawyki</h2><button class="btn sm" data-action="habit-new">${icon('plus', 16)} Dodaj</button></div>
    <p class="muted small">Kolejność tutaj = kolejność w „Dziś” i w siatce. Wyłączony nawyk znika z widoków, ale jego historia zostaje.</p>
    <ul class="habit-edit-list">${hs.map((h, i) => `<li class="${h.active ? '' : 'off'}">
      <span class="dot" style="--c:${h.color}"></span>
      <span class="he-name"><b>${esc(h.name)}</b><small class="muted">${esc(M.TYPES[h.type])}${h.type === 'auto' ? ' · ' + esc(M.SOURCES[h.source] || '') : ''}${h.goal ? ' · ' + (h.type === 'limit' ? 'limit ' : 'cel ') + h.goal + ' ' + (h.unit || '') : ''}${h.perWeek ? ` · ${h.perWeek}×/tydz.` : ''}${!M.moduleOn(M.habitModule(h), s0) ? ' · moduł wyłączony' : ''}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="habit-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="W górę">▲</button>
        <button class="icon-btn sm" data-action="habit-down" data-i="${i}" ${i === hs.length - 1 ? 'disabled' : ''} aria-label="W dół">▼</button>
        <label class="switch" title="Aktywny"><input type="checkbox" data-action="habit-active" data-i="${i}" ${h.active ? 'checked' : ''}><span></span></label>
        <button class="icon-btn sm" data-action="habit-edit" data-i="${i}" aria-label="Edytuj">${icon('edit', 16)}</button>
      </span></li>`).join('')}</ul></section>`;
}

export function render() {
  const s = M.settings();
  return `<header class="page-head"><div><p class="eyebrow">Konfiguracja</p><h1>Ustawienia</h1></div></header>
  <div class="settings-top">
    ${aboutCard()}
    <div class="stack">
      <section class="card"><h2>Kopia zapasowa</h2>
        <p class="muted">Plik JSON ze wszystkimi wpisami i przepisami (bez zdjęć). Dobrze zrobić raz na jakiś czas, nawet z synchronizacją.</p>
        <div class="form-actions left"><button class="btn ghost" data-action="export">${icon('download', 16)} Pobierz kopię</button>
        <label class="btn ghost">${icon('upload', 16)} Wczytaj kopię<input type="file" accept=".json,application/json" hidden data-action="import"></label></div>
      </section>
      <section class="card"><h2>Wygląd</h2>${pills('theme', { auto: 'Jak system', light: 'Jasny', dark: 'Ciemny' }, s.theme, { toggleable: false })}</section>
    </div>
  </div>
  <div class="grid-2 settings">
    <div class="stack">${syncCard()}${modulesCard()}</div>
    <div class="stack">${habitsCard()}</div>
  </div>`;
}

function habitForm(i, ctx) {
  const s = M.settings();
  const h = i === null ? { name: '', type: 'check', color: M.PALETTE[s.habits.length % M.PALETTE.length], active: true } : s.habits[i];
  openModal(`<h2>${i === null ? 'Nowy nawyk' : esc(h.name)}</h2><form class="form">
    <label>Nazwa<input name="name" value="${esc(h.name)}" required></label>
    <label>Typ</label>${pills('type', M.TYPES, h.type, { toggleable: false })}
    <div class="only-auto"><label>Źródło</label>${pills('source', M.SOURCES, h.source || 'run', { toggleable: false })}</div>
    <div class="row2 only-num"><label>Jednostka<input name="unit" value="${esc(h.unit || '')}" placeholder="min, str., h, km"></label>
    <label><span class="goal-label">Cel</span><input name="goal" inputmode="decimal" value="${h.goal ?? ''}"></label></div>
    <label>Ile razy w tygodniu<input name="perWeek" inputmode="numeric" value="${h.perWeek || ''}" placeholder="puste = codziennie"></label>
    <p class="muted small">Nawyki „X razy w tygodniu” (np. bieganie 3×) nie obniżają dziennego procentu w dni wolne.</p>
    <label>Kolor</label><div class="pills colors"><input type="hidden" name="color" value="${h.color}">${M.PALETTE.map((c) => `<button type="button" class="swatch${c === h.color ? ' on' : ''}" style="--c:${c}" data-pill="color" data-value="${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="form-actions">${i !== null ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button>` : ''}<button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      bindPills(m);
      const f = m.querySelector('form');
      const vis = () => {
        const t = f.type.value;
        m.querySelector('.only-auto').hidden = t !== 'auto';
        m.querySelector('.only-num').hidden = !(t === 'number' || t === 'limit');
        m.querySelector('.goal-label').textContent = t === 'limit' ? 'Limit (max)' : 'Cel dzienny';
      };
      m.addEventListener('click', (e) => { if (e.target.closest('[data-pill="type"]')) vis(); });
      vis();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const habit = { ...h, name: d.name.trim(), type: d.type, color: d.color, unit: d.unit?.trim() || (d.type === 'auto' ? { run: 'km', ride: 'km', magic: 'min', meal: '' }[d.source] : ''),
          goal: num(d.goal), perWeek: num(d.perWeek) || null, source: d.type === 'auto' ? d.source : undefined };
        if (!habit.id) habit.id = d.name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
        const habits = [...s.habits];
        if (i === null) habits.push(habit); else habits[i] = habit;
        await db.saveSettings({ ...s, habits });
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(`Usunąć „${h.name}” z listy? Zapisane wartości zostaną w bazie, ale nie będą widoczne. Zamiast tego możesz go po prostu wyłączyć.`)) return;
        await db.saveSettings({ ...s, habits: s.habits.filter((_, j) => j !== i) });
        closeModal(); ctx.rerender();
      });
    },
  });
}

export function mount(el, p, ctx) {
  bindPills(el);
  el.addEventListener('click', async (e) => {
    const themeBtn = e.target.closest('[data-pill="theme"]');
    if (themeBtn) { await db.saveSettings({ ...M.settings(), theme: themeBtn.dataset.value }); ctx.rerender(); return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action, i = t.dataset.i !== undefined ? Number(t.dataset.i) : null;
    const s = M.settings();
    if (a === 'habit-new') habitForm(null, ctx);
    else if (a === 'habit-edit') habitForm(i, ctx);
    else if (a === 'habit-up' || a === 'habit-down') {
      const habits = [...s.habits]; const j = a === 'habit-up' ? i - 1 : i + 1;
      [habits[i], habits[j]] = [habits[j], habits[i]];
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (a === 'tab-up' || a === 'tab-down') {
      const order = M.tabOrder(s); const j = a === 'tab-up' ? i - 1 : i + 1;
      [order[i], order[j]] = [order[j], order[i]];
      await db.saveSettings({ ...s, order }); ctx.rerender();
    } else if (a === 'sync') { db.syncNow().then(() => ctx.rerender()); toast('Synchronizuję…'); }
    else if (a === 'logout') { await db.signOut(); ctx.rerender(); }
    else if (a === 'sb-reset') { localStorage.removeItem('dpd.sbUrl'); localStorage.removeItem('dpd.sbKey'); location.reload(); }
    else if (a === 'signup') {
      const f = el.querySelector('[data-form="login"]');
      if (!f.reportValidity()) return;
      try {
        const res = await db.signUp(f.email.value.trim(), f.password.value);
        toast(res.session ? 'Konto założone, zalogowano' : 'Sprawdź skrzynkę i potwierdź e-mail, potem się zaloguj', 5000);
      } catch (err) { toast(err.message, 5000); }
    } else if (a === 'export') {
      const blob = new Blob([db.exportJSON()], { type: 'application/json' });
      const aEl = document.createElement('a');
      aEl.href = URL.createObjectURL(blob); aEl.download = `dzien-po-dniu-${today()}.json`; aEl.click();
      setTimeout(() => URL.revokeObjectURL(aEl.href), 2000);
    }
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.action === 'tab-name') {
      const s = M.settings();
      await db.saveSettings({ ...s, names: { ...(s.names || {}), [t.dataset.key]: t.value.trim() } });
      toast('Zapisano nazwę'); ctx.rerender();
    } else if (t.dataset.action === 'module') {
      const s = M.settings();
      await db.saveSettings({ ...s, modules: { ...s.modules, [t.dataset.key]: t.checked } }); ctx.rerender();
    } else if (t.dataset.action === 'habit-active') {
      const s = M.settings(); const habits = [...s.habits];
      habits[Number(t.dataset.i)] = { ...habits[Number(t.dataset.i)], active: t.checked };
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (t.dataset.action === 'import' && t.files[0]) {
      try { const n = await db.importJSON(await t.files[0].text()); toast(`Wczytano ${n} wpisów`); ctx.rerender(); }
      catch (err) { toast(err.message, 4000); }
    }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form === 'sbcfg') {
      const d = formData(f);
      localStorage.setItem('dpd.sbUrl', d.url.trim().replace(/\/$/, ''));
      localStorage.setItem('dpd.sbKey', d.key.trim());
      location.reload();
    } else if (f.dataset.form === 'login') {
      try { await db.signIn(f.email.value.trim(), f.password.value); toast('Zalogowano'); ctx.rerender(); }
      catch (err) { toast(err.message === 'Invalid login credentials' ? 'Zły e-mail lub hasło' : err.message, 4000); }
    }
  });
}
