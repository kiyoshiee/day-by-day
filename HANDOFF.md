# Day by day – notes for continuing work

Private habit and life tracker for the owner and invited friends. UI in English by default, Polish via a switch. Code comments are in Polish.
Live: https://kiyoshiee.github.io/day-by-day/ (GitHub Pages from `main`). Installed as a PWA on phones.
Last updated: 2026-12-03 (end of a long session; everything committed and live as dpd-v94, all views render in PL and EN).

## Stack
- Vanilla JS ES modules, no build step. Hash routing in `js/app.js` (`ROUTES`); each view in `js/views/*.js` exports `render(p)` and `mount(el, p, ctx)`.
- i18n: `L(pl, en)` from `js/i18n.js`.
- Data: IndexedDB local-first (`js/db.js`; the DB name stays `dzien-po-dniu` on purpose), synced to the Supabase table `records` (last-write-wins, RLS per user). The first sync on a new device takes the server's data. Settings snapshots are kept as `settingsbak:YYYY-MM-DD` (restore in Settings → Backup).
- Supabase client is vendored (`js/vendor/supabase.js`). `.github/workflows/keepalive.yml` pings Supabase every 3 days and makes a monthly commit, so **always `git fetch && git merge origin/main` before pushing**.
- Service worker `sw.js`: bump `CACHE = 'dpd-vN'` on each deploy (v94 as of this note) and list new JS files in its precache array.
- Config (`js/config.js`): Supabase URL + public anon key, Google Client ID, GitHub repo name, the owner email stored only as a SHA-256 hash. Never put secret or service_role keys in the client.

## Modules (`js/model.js` MODULES / TABS)
Today, Habits, Running, Cycling, Activities (other Strava sports), Card magic, Kitchen (meals, recipe book with staged method, shopping list, PDF; prompt in `js/recipes.js`), Tasks, Shopping (dictation), Calendar (Google Calendar + .ics fallback; multi-day events via `endDate`, inclusive; Google events are never copied locally – editing/deleting them needs a live connection), Language, Geocaching (GPX/ZIP import, stats, map, FP; log dates in Pacific time), Music (`js/views/music.js`, see below), Travel (`js/views/travel.js`: Equal Earth map, countries from marks + cache finds, cities via Nominatim, city cards with timeline and photos; shapes and country data in `js/data/world.js`, facts in `js/data/facts.js`), Daily Snippets (`sekunda`; "Migawki" in Polish). Every module tab has its own accent colour (`--mc` per `.view-<route>` in style.css).
Running, Cycling and Activities are one menu entry "Activities" (`js/views/sporthub.js`): sub-tabs Running / Cycling / Other keep their old addresses (#/bieganie, #/rower, #/aktywnosci), share one header with a single Strava import, and the menu opens the last used one (`dpd.sport`). Sub-tabs show only when they have data (all three when there is none yet); in Settings it is one row whose switch turns all three on/off.
Tab names can be renamed per user; `M.customName()` keeps default names language-aware.
Extras (`js/extras.js`): quick add, week summary, yearly goals, reminders, weekly auto backup.
Shopping: adding an item that is already on the list (same text) raises its `qty` (×N sticker, sources merged) instead of skipping it; items starting with an amount also show the total (`qtyTotal`, 1200 g → 1,2 kg). The count is editable in the item window.
Today: module habits open their form in place for the chosen day (`openModuleForm` in today.js: magic, meal, run, ride, act; geocaching still links to its tab); the language habit is a plain tick that sets `anki` on `lang:YYYY-MM-DD`.
Finances (`js/views/finance.js`, module `finanse`): Overview (month KPIs, spending ring chart by group or category, spending pace vs last month, 6 months by group, top payees (name variants merged by first word, e.g. IKEA), category changes vs last month, spending by weekday, income vs expenses from the first month with data, spending by group with per-group budgets and drill-down, daily chart, biggest expenses, 12-month income vs expenses), Year (yearly summary: KPIs vs previous year, most and least expensive month, month-by-month income/expense bars, groups with monthly average, top categories, top payees, biggest expenses), Transactions (by month, filters), Pending (review queue for imports: category suggestions, per-row approve/reject/split, bulk select / set category / approve / reject, double-click selects similar rows), Splitting (pending or saved expenses) replaces one record with parts that keep `orig` = the bank hash, so re-imports still see it as a duplicate. Investments (holdings, contributions, gain, allocation, monthly plan). Categories in `js/fincats.js` (groups → categories, special `transfer`/`friends` excluded from totals, an income with an expense category is a payback that lowers that category, old keys aliased (cooking/alcohol → daily since food was merged into one group), fixed Uber Eats → delivery / other Uber → taxi rule, merchant/product regexes for suggestions). Imports in `js/finimport.js`: bank CSV (PKO BP, mBank, ING, Revolut auto-detected, utf-8/windows-1250, column mapping, account and card numbers scrubbed, duplicates skipped by hash) and receipt photo OCR (Tesseract.js 5 from jsdelivr, Polish model, runs in the browser; known chains like Jeronimo Martins → Biedronka). Records `tx`, `txp` (pending), `asset`, `invop`; settings `finCfg { budgets (by group), investGoal, rules (learned merchant → category), rejected (hashes) }`. Bank data never needs bank credentials; files and photos are never uploaded, only date/amount/description are stored.
Kitchen: Journal grouped by month (newest open), time filter (≤30, ≤60, 60+ min on the dish’s minutes); Recipes filters by time, not cooked yet, ★4+, planned, plus sorting; recipe cards and the recipe window show two time chips without labels (book = recipe time, pan = your average from the journal); Planned sub-tab (`recipe.plan = { date }`, “Plan” button in the recipe window, “Cooked” opens the dish form and clears the plan); floating add button on phones.
Kitchen cooking timer: "Start cooking" on a recipe (with Pause/Resume; state in localStorage `dpd.cook` incl. pausedAt/pausedMs, survives reloads; banner on the Kitchen tab), "Done" opens the new-dish form with the recipe and the measured minutes. Recipe stage headers use a grid so long stage times wrap (under the title on phones).

## Owner-only Admin tab
- `js/owner.js` decides ownership from the email hash; `js/views/admin.js` is the tab. It is appended after Settings only for the owner and is not in MODULES, so it cannot be turned off or moved. Anyone else opening `#/admin` sees "No access".
- Real protection is in the database: `is_owner()`, `admin_users()`, `admin_stats()`, `admin_set_quota()` (schema.sql sections 7–8) refuse anyone else.
- Contents: space totals (files vs 1 GB, database vs 500 MB, accounts, sum of limits), sortable collapsible accounts table with per-account limit editing, "Publish my setup", reminders, a troubleshooting FAQ with direct links, and a link list. Update the FAQ/reminders there when something here changes.

## Supabase (SQL in `supabase/schema.sql`, all sections run)
1–3. `records` table, RLS, storage bucket `media`.
4. `app_defaults`: starting setup published by the owner (`db.template()`), used by anyone without their own settings.
5. `google_tokens` for the Edge Function `supabase/functions/google-token` (Google refresh tokens; secrets GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET live only in Supabase).
6. Storage limits: 1 MB per file, images only; `media_used_bytes()`.
7. Admin: `is_owner()`, `app_quota` (per-account limit), `quota_mb()`, upload policy using it, `admin_users()`, `admin_set_quota()`. Default 150 MB per account (owner default 900 MB). On 2026-12-03 the owner set their own limit to 500 MB in the Admin tab (stored in `app_quota`).
8. `admin_stats()`: database size and total file storage.
- Free plan limits: 500 MB database, 1 GB file storage, 5 GB egress/month. Entries are tiny; photos will run out first. The sum of assigned limits may exceed 1 GB – fine unless everyone fills theirs.

## Accounts and email
- Local data belongs to one account (`dpd.localOwner`); guest data is adopted by the first sign-in; sign-out syncs then wipes the device.
- Forgot/change password in Settings; recovery links open the new-password modal (`settingsView.newPassModal`).
- Supabase Auth sends mail through custom SMTP via **Brevo** (free; sender = owner's Gmail, verified). Templates in `supabase/email-templates.md` switch language with `{{ .Data.lang }}` (set by `db.setUserLang`).
- **Brevo SMTP keys expire after 90 days without use** (and at their set date). Symptom: no confirmation/reset emails. Fix: Brevo → SMTP & API → SMTP → new key → Supabase → Auth → SMTP Settings → Password → Save.
- Auth → URL Configuration: Site URL and Redirect URLs = the live URL above.

## Google Calendar
- OAuth app "In production" but unverified: max 100 users, a warning screen on connect (Advanced → Go to …). Tokens lapse after 6 months unused.

## Music (ListenBrainz)
- Last.fm now requires a paid Pro subscription for API keys, so the module uses ListenBrainz (free, public read API, no key). The user connects Spotify in ListenBrainz → Settings → Connect services; older history can be imported there from Last.fm or a Spotify data export.
- `js/music.js` + `js/views/music.js`: settings `musicCfg { user, syncedTo, syncedAt }`. `sync()` walks `/1/user/{user}/listens` backwards (max_ts, 1000 per page) down to the start of the last synced day and stores one record per day: `music:YYYY-MM-DD { plays, tracks[top 8], pick?, rating? }`. Covers: Cover Art Archive 250 px thumbnails. Top artists/tracks: `/1/stats/user/{user}/artists|recordings` (computed once a day; 204 until ready). Auto-sync at most every 20 min.
- Two separate things: song of the day = `pick` (chosen by hand) or the most played track (`songOf`); the song to rate = `rnd`, a random track from that day drawn once at sync and kept, preferring songs never rated before (`rateOf`, `drawFrom`), rated 1–10 (`rating`) on Today and in Music; Music shows a rated-songs table and score histogram. `musicCfg.v` (now 3) forces a one-time full resync when the stored data shape changes (v2 added `rnd`, v3 added Spotify `url` per track; songs without one link to Spotify search). Shown in Snippets day cards (no longer in Today’s “On this day”).

- Manual Spotify import (`importSpotify` in music.js, “Import from Spotify” in Music): Extended streaming history ZIP/JSON (or Account data), plays ≥ 30 s, podcasts skipped; per day the version with more plays wins (no double counting with ListenBrainz), ratings/picks kept. Music works without ListenBrainz when there is imported data. “Top” uses ListenBrainz stats or, if they have fewer plays, local daily data (`localTop`); #1 as a hero tile, the rest as ranked rows with bars.

- Day records also keep `arts` (per-day artist tally, top 40) so artist rankings count every play, not just the top 8 tracks; `musicCfg.v = 4` forced the LB resync for it. Artist photos and missing covers come from Deezer via the Edge Function `supabase/functions/music-img` (no secrets), cached per device in localStorage `dpd.mimg`; artists link to Spotify search.

## Reminders
- `settings.reminder = { on, time, tasks }`: evening banner + notification about unticked habits; `tasks` adds a morning (after 8:00) notification about overdue and today’s tasks (`checkTasks` in sw.js, once a day). Background notifications need the installed app (periodic background sync, Chrome on Android).

## Imports
- Strava `activities.csv` (Running/Cycling/Activities) and geocaching Pocket Query ZIP/GPX.
- Strava data lags (archive export is rare), so days after the last import are marked instead of shown as zero: `stravaUntil()`/`stravaPending()` in imports.js (import date, or the newest imported workout). Shown on Today (run/ride/act habit subtitle), in the Habits grid (striped cells) and in Week in review (“Strava until …” + a note). The time of the last import is stored in settings `imports: { strava, geo }` (`js/imports.js`); a badge next to the import buttons turns orange after 30 days.

## Habit logic worth knowing
- Types: `check`, `number` (goal), `limit` (max), `auto` (from a module). Frequency `daily` or `weekly` (N times a week).
- Percentages count a habit only from its first entry (`M.habitStart`).
- Habits → History (`?v=historia&h=<id>`): one habit since its first entry – also a "Year" card (done this year, pace, and the yearly goal from Settings for module habits) and a CSV export button – success ring, streaks, yearly heatmaps, months, weekly trend, recent entries. Habit names in Month/Year link there.
- Sub-tabs are remembered per module (`SUBTAB` in `js/app.js`, localStorage `dpd.sub.<route>`); links to the default sub-tab must carry it explicitly (`?tab=…`).
- Loop Habit Tracker import: `js/habitimport.js`. Export of all habits in the same format: `js/habitexport.js` (ZIP with Habits.csv + Checkmarks.csv, YES_MANUAL/NO/UNKNOWN, numbers ×1000), button "Export CSV" on the Habits tab; it round-trips through the importer. The Loop app itself only restores its own .db backups, not CSV.

## Sport records
- `records()` in `js/views/sport.js`: general tiles (longest, fastest, most climbing, longest moving time, best week, best month) and best times per distance (`cfg.distances`; run 5–42 km, ride 10–150 km). Times marked * are estimates from a whole longer workout (the Strava export has no best efforts).

## Repos and URLs
- `kiyoshiee/day-by-day`: the app. `kiyoshiee/dzien-po-dniu`: only redirect pages from the old URL (keeps the hash) – don't delete.

## Workflow used so far
1. Edit, test locally (`serve.ps1` static server on port 5173).
2. Bump the SW cache version, commit, fetch + merge, push, poll the live `sw.js` until the new version shows.
3. The owner does console work (GitHub, Supabase, Google, Brevo) and signs in themselves; never type passwords or secrets.

## Owner to-dos (not code)
- Test sign-up with a second email (Polish confirmation mail, starting setup applied, account visible in Admin) before inviting friends; publish the starting setup in Admin if not done.
- Turn on the weekly automatic backup (Settings → Backup).
- Brevo SMTP key: renew before ~90 days without sending (late February 2027).
- ListenBrainz → Last.fm history import: the “Connect to Last.FM” button did nothing for the owner; alternative is the Spotify “Extended streaming history” export imported in ListenBrainz → Settings → Import.

## Open ideas / follow-ups
- Unify “Saved”/“Deleted” toasts across all forms (some show them, some don’t).
- Native Android companion (not started): app time limits, home-screen widget (shopping + tasks), screen time → habit.
  - Strava sync via Health Connect: the Strava API now needs a paid subscription (checked 2026-12-07), and the archive export is rare, so Running/Cycling lag. Strava can write workouts to Health Connect on the phone; the companion app could read exercise sessions there (distance, duration, type, start time) and push them to Supabase as `run`/`ride`/`act` records (ids that do not clash with `:strava-` CSV ids, or matched by date + distance so a later CSV import does not duplicate them). Not verified in practice yet – first check that Strava actually writes sessions to Health Connect on the owner’s phone. Needs Android SDK on the owner's PC; APK installed from file. iPhone out of scope.
- Optional dictation alternative for Opera.
- A custom email domain would keep mail out of spam.

## Added 2026-12 (dpd-v110)
- **Body** (`js/views/body.js`, route `cialo`, module `cialo`): 4th sub-tab of Activities (hidden from the menu like `bieganie`/`rower`, toggled together with Activities in Settings). Records `body:<date>` → `{ date, kg, waist?, note? }` (one per day). Settings `body = { height, goal }`. 7-day trend, 30/90-day change, pace (regression over 28 days), BMI, goal ETA, weeks table with exercise minutes, "more exercise vs less" insight.
- **Subscriptions** (`js/subs.js`): records `sub:<id>` → `{ name, amount, cycle w|m|q|y, next, paused?, note? }`; `next` rolls forward automatically. Card at the bottom of Finance → Overview (suggestions from `subs` category transactions), reminder on Today for the next 2 days.
- **Your year** (`js/views/year.js` + `js/yearstats.js`, route `rok`, not in the menu): whole-app heatmap (habits 65% + other activity 35%), month bars, tiles, full-screen story with a shareable 1080×1350 PNG. Entry: Today card 15 Dec–15 Jan (`wrapCard`), links in Habits → Year and Finance → Year.
- `js/stats.js`: shared spending helpers (net of transfers/paybacks), used by week summary and year.
- Week in review: added Spending (with top group) and Weight rows.
- Transactions list: only newest month open, group bar per month, day headers with day totals, short merchant names (`shortName`).
