-- Tokeny Stravy. Dostęp ma tylko funkcja "strava" (klucz serwisowy),
-- przeglądarka nie może ich odczytać (RLS włączone, brak zasad, brak uprawnień).
create table if not exists public.strava_tokens (
  user_id          uuid primary key references auth.users on delete cascade,
  athlete_id       bigint,
  athlete_name     text,
  access_token     text not null,
  refresh_token    text not null,
  expires_at       bigint not null,
  scope            text,
  last_activity_at bigint default 0,
  last_sync        timestamptz
);
alter table public.strava_tokens enable row level security;
revoke all on public.strava_tokens from anon, authenticated;
grant all on public.strava_tokens, public.records to service_role;
