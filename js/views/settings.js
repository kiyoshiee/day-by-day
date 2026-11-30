// Widok "Ustawienia": synchronizacja (Supabase), lista nawyków, wygląd, kopia zapasowa.

import * as db from '../db.js';
import * as M from '../model.js';
import * as strava from '../strava.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills } from '../ui.js';
import { esc, num, today } from '../util.js';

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

function stravaCard() {
  if (!strava.configured() || !db.sync.user) return '';
  const st = strava.cachedStatus();
  return `<section class="card"><h2>Strava</h2>
    ${st?.connected
      ? `<p>Połączono${st.athlete ? ` jako <b>${esc(st.athlete)}</b>` : ''}. Nowe biegi i jazdy pobierają się same przy otwieraniu aplikacji (najwyżej raz na godzinę).</p>
         <p class="muted small">${st.last_sync ? `Ostatnio: ${new Date(st.last_sync).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
         <div class="form-actions left"><button class="btn strava" data-action="strava-sync">${icon('sync', 16)} Pobierz teraz</button>
         <button class="btn ghost" data-action="strava-full">Pobierz całą historię</button>
         <button class="btn ghost danger" data-action="strava-disconnect">Rozłącz</button></div>`
      : `<p>Połącz konto, a biegi i jazdy rowerem będą się zaciągać same, bez ręcznego importu.</p>
         <div class="form-actions left"><button class="btn strava" data-action="strava-connect">${icon('link', 16)} Połącz ze Stravą</button></div>`}
  </section>`;
}

function modulesCard() {
  const s = M.settings();
  return `<section class="card"><h2>Moduły</h2>
    <p class="muted small">Wyłączony moduł znika z menu, a jego automatyczne nawyki z „Dziś” i siatki. Dane zostają, po włączeniu wszystko wraca.</p>
    <ul class="habit-edit-list">${Object.entries(M.MODULES).map(([k, m]) => `<li class="${s.modules[k] === false ? 'off' : ''}">
      <span class="he-name"><b>${esc(m.label)}</b><small class="muted">${esc(m.desc)}</small></span>
      <label class="switch" title="Włączony"><input type="checkbox" data-action="module" data-key="${k}" ${s.modules[k] === false ? '' : 'checked'}><span></span></label>
    </li>`).join('')}</ul></section>`;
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
  <div class="grid-2 settings">
    <div class="stack">${syncCard()}${habitsCard()}</div>
    <div class="stack">
      ${stravaCard()}
      ${modulesCard()}
      <section class="card"><h2>Wygląd</h2>${pills('theme', { auto: 'Jak system', light: 'Jasny', dark: 'Ciemny' }, s.theme, { toggleable: false })}</section>
      <section class="card"><h2>Kopia zapasowa</h2>
        <p class="muted">Plik JSON ze wszystkimi wpisami (bez zdjęć). Dobrze zrobić raz na jakiś czas, nawet z synchronizacją.</p>
        <div class="form-actions left"><button class="btn ghost" data-action="export">${icon('download', 16)} Pobierz kopię</button>
        <label class="btn ghost">${icon('upload', 16)} Wczytaj kopię<input type="file" accept=".json,application/json" hidden data-action="import"></label></div>
      </section>
      <section class="card"><h2>O aplikacji</h2>
        <p class="muted">„Dzień po dniu”: Twój prywatny tracker. Działa offline, dane są Twoje. Kod możesz zmieniać dowolnie (folder <code>js/</code>).</p>
        <p class="muted small">Wpisów w bazie: ${db.allRecords().length}</p></section>
    </div>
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
        const habit = { ...h, name: d.name.trim(), type: d.type, color: d.color, unit: d.unit?.trim() || (d.type === 'auto' ? { run: 'km', magic: 'min', meal: '' }[d.source] : ''),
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
    } else if (a === 'sync') { db.syncNow().then(() => ctx.rerender()); toast('Synchronizuję…'); }
    else if (a === 'strava-connect') strava.connect();
    else if (a === 'strava-sync' || a === 'strava-full') {
      t.disabled = true; t.textContent = 'Pobieram…';
      try { const r = await strava.sync({ full: a === 'strava-full' }); toast(`Strava: ${r.added} nowych, ${r.updated} zaktualizowanych`, 5000); }
      catch (err) { toast(err.message, 6000); }
      ctx.rerender();
    } else if (a === 'strava-disconnect') {
      if (!confirm('Rozłączyć Stravę? Zaimportowane treningi zostaną w aplikacji.')) return;
      try { await strava.disconnect(); toast('Rozłączono'); } catch (err) { toast(err.message, 6000); }
      ctx.rerender();
    }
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
    if (t.dataset.action === 'module') {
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
