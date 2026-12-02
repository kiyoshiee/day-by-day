# Day by day – notes for continuing work

Private habit and life tracker. Owner-facing UI: English by default, Polish via switch. Code comments are in Polish.
Live: https://kiyoshiee.github.io/day-by-day/ (GitHub Pages from `main`; repo renamed from dzien-po-dniu – the old URL redirects), installed as a PWA on the phone.

## Stack
- Vanilla JS ES modules, no build step. Hash routing in `js/app.js` (`ROUTES`); each view in `js/views/*.js` exports `render(p)` and `mount(el, p, ctx)`.
- Data: IndexedDB local-first (`js/db.js`), synced to Supabase table `records` (last-write-wins). The first sync on a new device takes the server's data. Settings snapshots are kept as `settingsbak:YYYY-MM-DD` (restore in Settings → Backup).
- Supabase client is vendored (`js/vendor/supabase.js`). `.github/workflows/keepalive.yml` pings Supabase every 3 days and makes a monthly commit, so **always `git fetch && git merge origin/main` before pushing**.
- Service worker `sw.js`: bump `CACHE = 'dpd-vN'` on each deploy (currently v34). It fetches with no-cache and reloads the page on update.
- i18n: `L(pl, en)` from `js/i18n.js`.
- Config (`js/config.js`): Supabase URL + anon key, Google Client ID (Calendar), the owner email stored only as a SHA-256 hash (owner-only About links). Never put secret or service_role keys in the client.

## Modules (`js/model.js` MODULES / TABS)
Today, Habits (month/year), Running, Cycling, Activities (other Strava sports), Card magic, Cooking (meals, half-star ratings, recipe book with Markdown import/export + chat prompt in `js/recipes.js`, ingredients → shopping), Tasks, Shopping (voice dictation, smart splitting; dictation is unavailable in Opera), Calendar (Google Calendar + .ics fallback), Language (Anki, word bank, word of the day, meme), Geocaching (GPX/ZIP import, stats, map, owned caches, FP), Travel (`js/views/travel.js`: cities via OpenStreetMap Nominatim search, countries marked or derived from geocaching finds, Equal Earth SVG world map + country facts in `js/data/world.js`, generated from Natural Earth + mledoze/countries), Second of the day.
Extras (`js/extras.js`): quick add, week summary, optional yearly goals, reminders, auto backup. Settings has a phone menu mode (bottom bar or side drawer).

## Habit logic worth knowing
- Habit types: `check`, `number` (goal), `limit` (max), `auto` (from a module: run, ride, act, magic, meal, lang, geo, sekunda).
- A number habit may hold `true` = ticked without a number (Loop import). It counts as done but is excluded from sums/trends.
- Percentages and day score count a habit only from its **first entry** (or the `created` date set when the habit is added), via `M.habitStart` / `M.started`.
- Loop Habit Tracker import: `js/habitimport.js` (ZIP or CSV, root `Checkmarks.csv`, YES_MANUAL = done).

## Workflow used so far
1. Edit, test locally (`serve.ps1` static server on port 5173, or open the live site).
2. Bump SW cache version, commit (`Co-Authored-By` trailer), fetch + merge, push, poll the live file with curl until the change shows up.
3. The owner signs in themselves; never type passwords or secrets.

## Open ideas / follow-ups
- Feedback on the phone install and side drawer.
- Optional dictation alternative for Opera (e.g. a cloud speech API) – not chosen yet.
- Habit names imported from Loop can be renamed in Settings → Habits.

## Multiple accounts (added 2026-12-01)
- Local data belongs to one account (`dpd.localOwner`). Guest data is adopted by the first account that signs in; another account's local data is wiped before sync. Sign-out syncs first, then wipes this device (data stays in the cloud).
- Starting setup for new people: the owner publishes habits/modules/tab names+order/theme/lang to table `app_defaults` (Settings → About → "Publish my setup"). Anyone without their own `settings` record starts from it (`db.template()`, cached in localStorage). SQL: `supabase/schema.sql` section 4.
- Google Calendar lasting access: Edge Function `supabase/functions/google-token` (exchange/refresh/disconnect) keeps Google refresh tokens in table `google_tokens` (schema.sql section 5, no client access). Secrets GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET live only in Supabase. Without the function the calendar falls back to the 1-hour browser token.

## Later: native Android companion (agreed plan, not started)
- PWA cannot block other apps or add home-screen widgets; needs a small native Android app (Kotlin).
- Scope: app time limits (UsageStatsManager + AccessibilityService overlay, e.g. Instagram after 5 min), a widget (shopping + tasks, quick add task/event), and pushing daily screen time to Supabase so the "Screen time" habit fills itself.
- Build on the owner's PC: Java and Git present; Android SDK command-line tools not installed (~3–5 GB). Ship as an APK installed from file; testing rounds on the owner's phone.
- iPhone would need the Screen Time API (paid Apple account + entitlement + Mac) – out of scope.

## Next session (agreed 2026-12-02)
- DONE 2026-12-03: repo renamed to `day-by-day` (git remote updated); repo `kiyoshiee/dzien-po-dniu` now holds only the redirect pages (needs Pages enabled). Code already points to the new name (GITHUB_REPO). Then: create a new repo `dzien-po-dniu` with the redirect `index.html` + `404.html` (old URL → /day-by-day/, keeps hash), enable Pages on it; update Google Cloud branding URLs (home page, privacy) and Supabase Auth → URL Configuration (Site URL + Redirect URLs); reinstall the phone PWA from the new URL. IndexedDB name stays `dzien-po-dniu` on purpose.
- Email for friends: Supabase built-in SMTP only mails project members → set custom SMTP (Resend/Brevo) in Auth → SMTP Settings; check URL Configuration.
- Storage limits: run `supabase/schema.sql` section 6 (1 MB per file, images only, 150 MB per account, owner 900 MB). Owner used 117.8 MB (2924 photos) on 2026-12-02.
- Email (2026-12-03): Supabase Auth uses custom SMTP via Brevo (free plan, no card; sender = owner's Gmail, verified). Brevo SMTP keys expire after their set expiry AND after 90 days without use – if friends say confirmation/reset emails don't arrive, generate a new SMTP key in Brevo (SMTP & API → SMTP) and paste it into Supabase → Auth → SMTP Settings. Gmail-as-sender may land in spam; a custom domain fixes that.
