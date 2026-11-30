// Dane Twojego projektu Supabase (Project Settings -> API Keys).
// Klucz "publishable" jest publiczny z założenia - dane chroni logowanie
// i zasady RLS z pliku supabase/schema.sql. NIGDY nie wklejaj tu klucza "secret" / "service_role".

export const SUPABASE_URL = 'https://ohklhptbjupwjgiaozps.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_TyawaL5iwj7pEPjI690Kig_IBALLRls';

// Client ID aplikacji API na Stravie (strava.com/settings/api). Jest publiczny.
// Client Secret NIE trafia tutaj – siedzi w sekretach funkcji w Supabase.
export const STRAVA_CLIENT_ID = '';
