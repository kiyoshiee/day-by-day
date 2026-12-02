-- "Day by day": schemat bazy dla Supabase.
-- Wklej całość w Supabase -> SQL Editor -> New query -> Run.
-- Można uruchomić ponownie, nic się nie zepsuje.

-- 1. Tabela na wszystkie wpisy (dni, biegi, sesje, dania, zadania, klatki, ustawienia)
create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users on delete cascade,
  id         text    not null,
  kind       text    not null,
  date       date,
  data       jsonb   not null default '{}'::jsonb,
  updated_at bigint  not null,
  deleted    boolean not null default false,
  server_ts  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index if not exists records_sync_idx on public.records (user_id, server_ts);

-- znacznik czasu serwera przy każdej zmianie (do synchronizacji między urządzeniami)
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_ts := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- 2. Bezpieczeństwo: każdy widzi i zmienia tylko swoje wpisy
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;
alter table public.records enable row level security;
drop policy if exists "records_select_own" on public.records;
drop policy if exists "records_insert_own" on public.records;
drop policy if exists "records_update_own" on public.records;
drop policy if exists "records_delete_own" on public.records;
create policy "records_select_own" on public.records for select to authenticated using ((select auth.uid()) = user_id);
create policy "records_insert_own" on public.records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "records_update_own" on public.records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "records_delete_own" on public.records for delete to authenticated using ((select auth.uid()) = user_id);

-- 3. Prywatny "kubełek" na zdjęcia i klatki (każdy użytkownik ma swój folder)
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

drop policy if exists "media_select_own" on storage.objects;
drop policy if exists "media_insert_own" on storage.objects;
drop policy if exists "media_update_own" on storage.objects;
drop policy if exists "media_delete_own" on storage.objects;
create policy "media_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 4. Układ startowy dla nowych osób (nawyki, moduły, kolejność zakładek).
--    Czytać może każdy (także bez konta), zapisywać tylko właściciel aplikacji
--    (porównanie skrótu SHA-256 e-maila, ten sam co OWNER_EMAIL_SHA256 w js/config.js).
create table if not exists public.app_defaults (
  id         text primary key,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select on public.app_defaults to anon, authenticated;
grant insert, update on public.app_defaults to authenticated;
alter table public.app_defaults enable row level security;
drop policy if exists "defaults_read" on public.app_defaults;
drop policy if exists "defaults_owner_insert" on public.app_defaults;
drop policy if exists "defaults_owner_update" on public.app_defaults;
create policy "defaults_read" on public.app_defaults for select to anon, authenticated using (true);
create policy "defaults_owner_insert" on public.app_defaults for insert to authenticated
  with check (encode(sha256(convert_to(lower(auth.jwt() ->> 'email'), 'UTF8')), 'hex') = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b');
create policy "defaults_owner_update" on public.app_defaults for update to authenticated
  using (encode(sha256(convert_to(lower(auth.jwt() ->> 'email'), 'UTF8')), 'hex') = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b')
  with check (encode(sha256(convert_to(lower(auth.jwt() ->> 'email'), 'UTF8')), 'hex') = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b');

-- 5. Stały dostęp do Kalendarza Google: klucze odświeżania (refresh token) od Google.
--    Przeglądarka nie ma do tej tabeli żadnego dostępu (brak reguł = brak dostępu);
--    czyta ją i zapisuje tylko funkcja supabase/functions/google-token (klucz serwisowy).
create table if not exists public.google_tokens (
  user_id       uuid primary key references auth.users on delete cascade,
  refresh_token text not null,
  updated_at    timestamptz not null default now()
);
alter table public.google_tokens enable row level security;
revoke all on public.google_tokens from anon, authenticated;
grant select, insert, update, delete on public.google_tokens to service_role;

-- 6. Limity plików: najwyżej 1 MB na plik, tylko obrazki, i najwyżej 150 MB plików na konto
--    (właściciel aplikacji – 900 MB). Darmowy plan ma 1 GB na wszystkich.
update storage.buckets
   set file_size_limit = 1048576,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'media';

create or replace function public.media_used_bytes(uid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)
    from storage.objects
   where bucket_id = 'media' and (storage.foldername(name))[1] = uid::text
$$;
revoke all on function public.media_used_bytes(uuid) from public, anon;
grant execute on function public.media_used_bytes(uuid) to authenticated;

drop policy if exists "media_insert_own" on storage.objects;
create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.media_used_bytes((select auth.uid())) < (case
      when encode(sha256(convert_to(lower(auth.jwt() ->> 'email'), 'UTF8')), 'hex') = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b'
      then 900 else 150 end) * 1024 * 1024);

-- 7. Panel administratora (tylko właściciel): lista kont z zajętym miejscem i indywidualne limity.
--    Właściciel = e-mail o skrócie SHA-256 jak w js/config.js (OWNER_EMAIL_SHA256).
create or replace function public.is_owner() returns boolean
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(lower(coalesce(auth.jwt() ->> 'email', '')), 'UTF8')), 'hex')
         = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b'
$$;

-- indywidualne limity plików (MB); brak wpisu = 150 MB, właściciel = 900 MB
create table if not exists public.app_quota (
  user_id uuid primary key references auth.users on delete cascade,
  mb      integer not null check (mb between 10 and 2000)
);
alter table public.app_quota enable row level security;
revoke all on public.app_quota from anon, authenticated;

create or replace function public.quota_mb(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select mb from public.app_quota where user_id = uid),
                  case when public.is_owner() then 900 else 150 end)
$$;
revoke all on function public.quota_mb(uuid) from public, anon;
grant execute on function public.quota_mb(uuid) to authenticated;

drop policy if exists "media_insert_own" on storage.objects;
create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.media_used_bytes((select auth.uid())) < public.quota_mb((select auth.uid())) * 1024 * 1024);

-- lista kont (tylko dla właściciela)
create or replace function public.admin_users()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
               files bigint, bytes bigint, records bigint, quota_mb integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at,
         (select count(*) from storage.objects o where o.bucket_id = 'media' and (storage.foldername(o.name))[1] = u.id::text),
         public.media_used_bytes(u.id),
         (select count(*) from public.records r where r.user_id = u.id and not r.deleted),
         coalesce((select q.mb from public.app_quota q where q.user_id = u.id),
                  case when encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') = 'dd30865cb73ca0e70215d2c3f599cedbae1a15b8c6060787f50db295031abd3b' then 900 else 150 end)
    from auth.users u
   order by u.created_at;
end $$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;

-- zmiana limitu wybranej osoby (tylko właściciel); mb = null → powrót do domyślnego
create or replace function public.admin_set_quota(uid uuid, mb integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  if mb is null then delete from public.app_quota where user_id = uid;
  else insert into public.app_quota (user_id, mb) values (uid, mb)
       on conflict (user_id) do update set mb = excluded.mb; end if;
end $$;
revoke all on function public.admin_set_quota(uuid, integer) from public, anon;
grant execute on function public.admin_set_quota(uuid, integer) to authenticated;

-- 8. Panel administratora: łączne zajęte miejsce (baza i pliki) – tylko dla właściciela.
create or replace function public.admin_stats()
returns table (db_bytes bigint, storage_bytes bigint, storage_files bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  return query
  select pg_database_size(current_database())::bigint,
         coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0)::bigint,
         (select count(*) from storage.objects o)::bigint;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
