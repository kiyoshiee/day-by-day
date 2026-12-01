# Day by day (Dzień po dniu)

Interfejs po angielsku (domyślnie) albo po polsku: Ustawienia → Wygląd i język. Teksty w kodzie są parami L('pl', 'en'), patrz js/i18n.js.

Prywatny tracker: nawyki, bieganie, magia karciana, gotowanie, zadania i „1 sekunda dziennie”.
Działa w przeglądarce na komputerze i telefonie (można dodać do ekranu głównego jak aplikację), także offline.

- **Strona:** GitHub Pages (darmowe)
- **Dane i zdjęcia:** Supabase (darmowy plan: baza + 1 GB na pliki), synchronizacja telefon ↔ komputer
- **Kod:** zwykły HTML/CSS/JS, bez instalowania czegokolwiek i bez kompilacji

## Co jest w środku

| Zakładka | Co robi |
|---|---|
| **Dziś** | odhaczanie nawyków, nastrój i energia, zdanie dnia, wdzięczność, zadania na dziś, „tego dnia kiedyś” |
| **Nawyki** | siatka miesiąca (kolorowe kratki), % dzienny/tygodniowy, nastrój, trendy (sen, telefon, czytanie…), mapa całego roku |
| **Bieganie** | dziennik biegów (data, godzina, dystans, czas, tempo, trasa, rodzaj, samopoczucie, link do Stravy), rekordy, wykresy, import historii ze Stravy |
| **Magia** | sesje ćwiczeń (czas, co ćwiczyłem, czego się nauczyłem) + biblioteka (Trick / Sleight / Flourish / Routine / Theory) ze statusem, linkami, notatkami i licznikiem pokazów |
| **Kuchnia** | dania ze zdjęciami, ocena ★ co pół gwiazdki, werdykt „wracam / może / nigdy więcej”, notatki co poprawić, historia gotowania tego samego dania; książka przepisów z importem/eksportem Markdown (.md) - format i gotowe polecenie dla czatu są w oknie Import, parser w js/recipes.js |
| **Język** | dziennik nauki (Anki zrobione, minuty, co robiłem), słówko dnia (wbudowana lista hiszpańska), własna baza trudniejszych słówek z powtórkami co 1/2/4/8/16 dni, mapa roku |
| **Geocaching** | wyjścia (znalezione, DNF, miejsce, zdjęcia), zapamiętane skrytki (FP, typ, D/T, link GC), kamienie milowe, stan sprzed aplikacji |
| **Zadania** | pasek tygodnia, listy (#dom, #praca), szybkie dodawanie: "jutro", "pt", "!" = ważne; przekładanie na jutro, % tygodnia, wykres zrobionych |
| **Sekunda** | klatka z każdego dnia z rocznych filmów; widok „ten dzień w innych latach” i cały rok w miniaturach |
| **Ustawienia** | linki do GitHuba i Supabase, nazwy i kolejność zakładek, włączanie modułów, lista nawyków (dodawanie, kolejność, cele, kolory), synchronizacja, motyw, kopia zapasowa |

Nawyki „Bieganie”, „Magia karciana” i „Gotowanie” odhaczają się same, kiedy dodasz bieg, sesję albo danie.
Nawyki z celem „X razy w tygodniu” nie psują dziennego procentu w dni wolne.

## Sekunda dziennie: jak wgrać film

1. Zakładka **Sekunda → Import filmu**.
2. Wybierz rok i plik filmu (najlepiej MP4).
3. Ustaw, w której sekundzie zaczyna się 1 stycznia (domyślnie 6, bo na początku jest intro).
4. Przesuń suwak na kilka dni i sprawdź, czy klatka pasuje do daty. W razie czego popraw przyciskami ±0,1 s / ±1 s.
5. **Wytnij klatki.** Film nie jest nigdzie wysyłany, zapisują się tylko małe zdjęcia (ok. 40–60 KB na dzień).

## Import ze Stravy

strava.com → Ustawienia → Moje konto → **Pobierz lub usuń konto** → poproś o archiwum → rozpakuj ZIP →
w aplikacji: **Bieganie → Import ze Stravy** → wybierz `activities.csv`. Ponowny import nie dubluje biegów.

## Konfiguracja od zera (gdyby trzeba było postawić drugi raz)

1. **Supabase:** nowy projekt → *SQL Editor* → wklej `supabase/schema.sql` → *Run*.
2. W *Project Settings → API* skopiuj **Project URL** i klucz **anon / publishable** do `js/config.js`
   (albo wpisz je w aplikacji: Ustawienia → Synchronizacja). Klucz anon jest publiczny z założenia, dane chroni logowanie i zasady RLS.
   **Nigdy nie wklejaj klucza `service_role`.**
3. W aplikacji: Ustawienia → **Załóż konto** (e-mail + hasło), potwierdź maila.
4. Potem w Supabase: *Authentication → Sign In / Providers* → wyłącz **Allow new users to sign up**, żeby nikt obcy nie założył konta.
5. **GitHub Pages:** repozytorium → *Settings → Pages* → *Deploy from a branch* → `main` / `/ (root)`.

## Jak coś zmienić

- Lista nawyków, cele, kolory: w aplikacji, **Ustawienia → Nawyki**.
- Wygląd: `css/style.css` (kolory na górze pliku, w `:root`).
- Każda zakładka to osobny plik w `js/views/` (np. `runs.js` = bieganie).
- Na GitHubie możesz edytować plik bezpośrednio w przeglądarce (ikonka ołówka). Po zapisaniu strona odświeży się sama w ciągu ok. minuty.

## Kopia zapasowa

Ustawienia → **Pobierz kopię**: plik JSON ze wszystkimi wpisami (bez zdjęć, te są w Supabase Storage).
Dane są też zawsze w przeglądarce na każdym urządzeniu, na którym używasz aplikacji.

Uwaga: darmowy projekt Supabase usypia się po ok. tygodniu bez żadnego użycia. Wtedy wystarczy wejść na supabase.com i kliknąć „Restore”. Nic nie znika.
