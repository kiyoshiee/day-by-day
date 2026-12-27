// Dane Twojego projektu Supabase (Project Settings -> API Keys).
// Klucz "publishable" jest publiczny z założenia - dane chroni logowanie
// i zasady RLS z pliku supabase/schema.sql. NIGDY nie wklejaj tu klucza "secret" / "service_role".

export const SUPABASE_URL = 'https://ohklhptbjupwjgiaozps.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_TyawaL5iwj7pEPjI690Kig_IBALLRls';

// Repozytorium z kodem (linki w Ustawieniach -> O aplikacji).
export const GITHUB_REPO = 'kiyoshiee/day-by-day';

// Linki administracyjne w Ustawieniach → O aplikacji widzi tylko właściciel.
// Zapisany jest skrót SHA-256 e-maila (małymi literami), nie sam e-mail – repozytorium jest publiczne.
export const OWNER_EMAIL_SHA256 = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b';
// Kalendarz Google: identyfikator klienta OAuth (Client ID) z console.cloud.google.com.
// Nie jest tajny. Puste = każdy wpisuje własny w zakładce Kalendarz → "ustawienia połączenia".
export const GOOGLE_CLIENT_ID = '454413866956-f52orrm77o1tc5npd7j0air1hc1q5e1f.apps.googleusercontent.com';

// Plik APK wersji na Androida (limity czasu). Pusty = instrukcji nie widać.
export const APK_URL = 'https://github.com/kiyoshiee/day-by-day/releases/latest/download/day-by-day.apk';
// Najnowsza wydana wersja. Zmieniaj dopiero, gdy plik jest już w Releases: od tego zależy pasek „Jest nowa wersja”.
export const APK = { code: 19, name: '0.9.10', note: { pl: 'Limity czasu mają menu boczne, widżet „Dzisiaj” trzyma kolejność nawyków, a czas ekranowy wszędzie jest taki sam. Twoje limity i zgody zostają.', en: 'Time limits have the side menu, the Today widget keeps your habit order, and screen time is the same everywhere. Your limits and permissions stay.' } };
