-- futbolik: jokerler (Süre Dondur + Harf Aç), günlük joker ve yeni oyuncu hediyesi.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001_auth_leaderboards.sql daha önce çalıştırılmış olmalı (profiles tablosu).
--
-- joker_freeze      : elindeki Süre Dondur jokeri sayısı
-- joker_letter      : elindeki Harf Aç jokeri sayısı
-- joker_daily_on    : günlük jokerin en son alındığı gün (İstanbul saatiyle)
-- jokers_granted_at : yeni oyuncu hediyesinin (her jokerden 10) verildiği an; boşsa ilk istekte verilir
--
-- Sayılar yalnızca aşağıdaki fonksiyonlarla değişir. Kullanıcıların profiles tablosunda güncelleyebildiği tek sütun
-- display_name'dir (001: grant update (display_name)); bu yüzden kimse kendine elle joker yazamaz.

-- ---------------------------------------------------------------------------
-- 1) Yeni sütunlar
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists joker_freeze integer not null default 0;
alter table public.profiles add column if not exists joker_letter integer not null default 0;
alter table public.profiles add column if not exists joker_daily_on date;
alter table public.profiles add column if not exists jokers_granted_at timestamptz;

alter table public.profiles drop constraint if exists profiles_joker_counts;
alter table public.profiles add constraint profiles_joker_counts
  check (joker_freeze between 0 and 9999 and joker_letter between 0 and 9999);

-- ---------------------------------------------------------------------------
-- 2) Ortak yanıt biçimi
-- ---------------------------------------------------------------------------
create or replace function public.joker_json(r public.profiles, p_granted boolean default false)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'freeze', r.joker_freeze,
    'letter', r.joker_letter,
    'daily_on', r.joker_daily_on,
    'today', (now() at time zone 'Europe/Istanbul')::date,
    'granted', p_granted
  );
$$;
revoke all on function public.joker_json(public.profiles, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Durumu oku (ve yeni oyuncuysa hediyeyi ver: her jokerden 10, bir kez)
-- ---------------------------------------------------------------------------
create or replace function public.joker_state()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.profiles;
  granted boolean := false;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;

  update public.profiles
     set joker_freeze = least(joker_freeze + 10, 9999),
         joker_letter = least(joker_letter + 10, 9999),
         jokers_granted_at = now()
   where id = uid and jokers_granted_at is null
  returning * into r;
  if found then
    granted := true;
  else
    select * into r from public.profiles where id = uid;
    if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  end if;

  return public.joker_json(r, granted);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Günlük joker: İstanbul gününde bir kez, oyuncunun seçtiği jokerden 1 adet
-- ---------------------------------------------------------------------------
create or replace function public.claim_daily_joker(p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Istanbul')::date;
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('freeze', 'letter') then raise exception 'bad_joker' using errcode = '22023'; end if;

  update public.profiles
     set joker_freeze = case when p_kind = 'freeze' then least(joker_freeze + 1, 9999) else joker_freeze end,
         joker_letter = case when p_kind = 'letter' then least(joker_letter + 1, 9999) else joker_letter end,
         joker_daily_on = today
   where id = uid and (joker_daily_on is null or joker_daily_on < today)
  returning * into r;
  if not found then
    select * into r from public.profiles where id = uid;
    if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
    raise exception 'already_claimed' using errcode = 'P0001';
  end if;

  return public.joker_json(r, false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5) Joker kullan: elde varsa 1 azaltır, yoksa hata
-- ---------------------------------------------------------------------------
create or replace function public.use_joker(p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('freeze', 'letter') then raise exception 'bad_joker' using errcode = '22023'; end if;

  update public.profiles
     set joker_freeze = case when p_kind = 'freeze' then joker_freeze - 1 else joker_freeze end,
         joker_letter = case when p_kind = 'letter' then joker_letter - 1 else joker_letter end
   where id = uid
     and ((p_kind = 'freeze' and joker_freeze > 0) or (p_kind = 'letter' and joker_letter > 0))
  returning * into r;
  if not found then raise exception 'no_joker' using errcode = 'P0001'; end if;

  return public.joker_json(r, false);
end;
$$;

revoke all on function public.joker_state() from public, anon;
revoke all on function public.claim_daily_joker(text) from public, anon;
revoke all on function public.use_joker(text) from public, anon;
grant execute on function public.joker_state() to authenticated;
grant execute on function public.claim_daily_joker(text) to authenticated;
grant execute on function public.use_joker(text) to authenticated;

-- Sunucu yeni fonksiyonları hemen görsün (PostgREST şema önbelleği)
notify pgrst, 'reload schema';
