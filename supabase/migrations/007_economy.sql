-- futbolik: altın + elmas ekonomisi ve mağaza.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- Önce 001, 005 ve 006 çalıştırılmış olmalı (profiles tablosu, avatar sütunları, joker sütunları).
--
-- PAY-TO-WIN DEĞİL: altın ve elmasla yalnızca görünüm (avatar, çerçeve, rozet, isim rengi) ve joker alınır.
-- Gerçek parayla satın alma şimdilik yok.
--
-- profiles'a eklenen sütunlar
--   gold, gems           : bakiye
--   economy_started_at   : yeni oyuncu başlangıç altınının (500) verildiği an; boşsa ilk istekte verilir
--   login_day, login_streak : son günlük giriş ödülünün günü (İstanbul) ve üst üste giriş serisi
--   game_day, game_gold  : oyunlardan kazanılan altın (günlük sınır için: hangi gün, ne kadar)
--   frame_id, badge_id, name_fx : takılı çerçeve, rozet ve isim efekti (herkese görünür)
-- Tablolar
--   shop_items      : mağaza kataloğu ve fiyatlar (src/data/shop.ts ile aynı olmalı)
--   user_items      : kimin hangi ürünü aldığı (yalnızca sahibi okur)
--   economy_awards  : verilmiş tek seferlik ödüller (haftalık liderlik elması iki kez verilmesin)
--
-- Bakiye ve sahiplik yalnızca aşağıdaki fonksiyonlarla değişir. Kullanıcıların profiles tablosunda güncelleyebildiği
-- tek sütun display_name'dir (001: grant update (display_name)); bu yüzden kimse kendine elle altın yazamaz.
-- Ödül miktarlarını sunucu belirler; istemci yalnızca oyunun sonucunu bildirir ve günlük sınır sunucuda uygulanır.

-- ---------------------------------------------------------------------------
-- 1) Yeni sütunlar
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists gold integer not null default 0;
alter table public.profiles add column if not exists gems integer not null default 0;
alter table public.profiles add column if not exists economy_started_at timestamptz;
alter table public.profiles add column if not exists login_day date;
alter table public.profiles add column if not exists login_streak integer not null default 0;
alter table public.profiles add column if not exists game_day date;
alter table public.profiles add column if not exists game_gold integer not null default 0;
alter table public.profiles add column if not exists frame_id text;
alter table public.profiles add column if not exists badge_id text;
alter table public.profiles add column if not exists name_fx text;

alter table public.profiles drop constraint if exists profiles_economy_values;
alter table public.profiles add constraint profiles_economy_values
  check (gold between 0 and 9999999 and gems between 0 and 9999999 and login_streak >= 0 and game_gold between 0 and 400);
alter table public.profiles drop constraint if exists profiles_look_format;
alter table public.profiles add constraint profiles_look_format
  check ((frame_id is null or frame_id ~ '^[a-z0-9-]{1,24}$')
     and (badge_id is null or badge_id ~ '^[a-z0-9-]{1,24}$')
     and (name_fx is null or name_fx ~ '^[a-z0-9-]{1,24}$'));

-- ---------------------------------------------------------------------------
-- 2) Mağaza kataloğu (fiyatlar burada belirlenir; istemcideki liste yalnızca gösterim içindir)
-- ---------------------------------------------------------------------------
create table if not exists public.shop_items (
  id text primary key,
  kind text not null check (kind in ('joker', 'avatar', 'frame', 'badge', 'namefx')),
  ref text not null check (ref ~ '^[a-z0-9-]{1,24}$'),
  currency text not null check (currency in ('gold', 'gem')),
  price integer not null check (price >= 0),
  joker_kind text check (joker_kind is null or joker_kind in ('freeze', 'letter')),
  joker_qty integer check (joker_qty is null or joker_qty between 1 and 100),
  active boolean not null default true,
  check (id = kind || ':' || ref),
  check ((kind = 'joker') = (joker_kind is not null and joker_qty is not null))
);

insert into public.shop_items (id, kind, ref, currency, price, joker_kind, joker_qty) values
  ('joker:freeze-1', 'joker', 'freeze-1', 'gold', 60, 'freeze', 1),
  ('joker:freeze-5', 'joker', 'freeze-5', 'gold', 250, 'freeze', 5),
  ('joker:letter-1', 'joker', 'letter-1', 'gold', 40, 'letter', 1),
  ('joker:letter-5', 'joker', 'letter-5', 'gold', 170, 'letter', 5),
  ('avatar:altin-top', 'avatar', 'altin-top', 'gold', 500, null, null),
  ('avatar:ates-topu', 'avatar', 'ates-topu', 'gold', 600, null, null),
  ('avatar:buz-kupa', 'avatar', 'buz-kupa', 'gold', 600, null, null),
  ('avatar:yildirim-gol', 'avatar', 'yildirim-gol', 'gold', 700, null, null),
  ('avatar:gece-stadi', 'avatar', 'gece-stadi', 'gold', 800, null, null),
  ('avatar:kral-taci', 'avatar', 'kral-taci', 'gold', 900, null, null),
  ('avatar:elmas-top', 'avatar', 'elmas-top', 'gem', 30, null, null),
  ('avatar:kuyruklu-yildiz', 'avatar', 'kuyruklu-yildiz', 'gem', 35, null, null),
  ('avatar:galaksi-top', 'avatar', 'galaksi-top', 'gem', 40, null, null),
  ('avatar:efsane-kupa', 'avatar', 'efsane-kupa', 'gem', 50, null, null),
  ('frame:bronz', 'frame', 'bronz', 'gold', 200, null, null),
  ('frame:gumus', 'frame', 'gumus', 'gold', 350, null, null),
  ('frame:zumrut', 'frame', 'zumrut', 'gold', 500, null, null),
  ('frame:altin', 'frame', 'altin', 'gold', 600, null, null),
  ('frame:neon', 'frame', 'neon', 'gold', 750, null, null),
  ('frame:alev', 'frame', 'alev', 'gold', 900, null, null),
  ('badge:kaptan', 'badge', 'kaptan', 'gold', 250, null, null),
  ('badge:golcu', 'badge', 'golcu', 'gold', 300, null, null),
  ('badge:duvar', 'badge', 'duvar', 'gold', 300, null, null),
  ('badge:yildiz', 'badge', 'yildiz', 'gold', 400, null, null),
  ('badge:kral', 'badge', 'kral', 'gold', 600, null, null),
  ('namefx:altin', 'namefx', 'altin', 'gem', 15, null, null),
  ('namefx:buz', 'namefx', 'buz', 'gem', 15, null, null),
  ('namefx:ates', 'namefx', 'ates', 'gem', 20, null, null),
  ('namefx:neon', 'namefx', 'neon', 'gem', 25, null, null),
  ('namefx:gokkusagi', 'namefx', 'gokkusagi', 'gem', 30, null, null),
  ('namefx:galaksi', 'namefx', 'galaksi', 'gem', 40, null, null)
on conflict (id) do update set kind = excluded.kind, ref = excluded.ref, currency = excluded.currency, price = excluded.price,
  joker_kind = excluded.joker_kind, joker_qty = excluded.joker_qty, active = true;

alter table public.shop_items enable row level security;
drop policy if exists "shop_items: herkes okur" on public.shop_items;
create policy "shop_items: herkes okur" on public.shop_items for select using (true);
revoke all on public.shop_items from anon, authenticated;
grant select on public.shop_items to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Sahip olunan ürünler ve verilmiş ödüller
-- ---------------------------------------------------------------------------
create table if not exists public.user_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.shop_items (id),
  currency text not null,
  price integer not null,
  bought_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.user_items enable row level security;
drop policy if exists "user_items: kendi ürünlerini okur" on public.user_items;
create policy "user_items: kendi ürünlerini okur" on public.user_items for select using (auth.uid() = user_id);
revoke all on public.user_items from anon, authenticated;
grant select on public.user_items to authenticated;

create table if not exists public.economy_awards (
  user_id uuid not null references public.profiles (id) on delete cascade,
  award_key text not null,
  gold integer not null default 0,
  gems integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, award_key)
);
alter table public.economy_awards enable row level security;
drop policy if exists "economy_awards: kendi ödüllerini okur" on public.economy_awards;
create policy "economy_awards: kendi ödüllerini okur" on public.economy_awards for select using (auth.uid() = user_id);
revoke all on public.economy_awards from anon, authenticated;
grant select on public.economy_awards to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Ortak yanıt biçimi
-- ---------------------------------------------------------------------------
create or replace function public.economy_json(r public.profiles, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'gold', r.gold,
    'gems', r.gems,
    'login_day', r.login_day,
    'login_streak', r.login_streak,
    'game_day', r.game_day,
    'game_gold', r.game_gold,
    'frame_id', r.frame_id,
    'badge_id', r.badge_id,
    'name_fx', r.name_fx,
    'freeze', r.joker_freeze,
    'letter', r.joker_letter,
    'owned', coalesce((select jsonb_agg(ui.item_id order by ui.bought_at) from public.user_items ui where ui.user_id = r.id), '[]'::jsonb),
    'today', (now() at time zone 'Europe/Istanbul')::date
  ) || coalesce(p_extra, '{}'::jsonb);
$$;
revoke all on function public.economy_json(public.profiles, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) Durumu oku (yeni oyuncuysa başlangıç altını: 500, bir kez)
-- ---------------------------------------------------------------------------
create or replace function public.economy_state()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.profiles;
  started boolean := false;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;

  update public.profiles
     set gold = least(gold + 500, 9999999), economy_started_at = now()
   where id = uid and economy_started_at is null
  returning * into r;
  if found then
    started := true;
  else
    select * into r from public.profiles where id = uid;
    if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  end if;

  return public.economy_json(r, jsonb_build_object('started', started));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6) Günlük giriş ödülü: İstanbul gününde bir kez 50 altın; üst üste girişte seri artar,
--    serinin her 7. gününde 10 elmas. Bugün alındıysa ödül 0 döner (hata değil).
-- ---------------------------------------------------------------------------
create or replace function public.claim_daily_login()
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
  s integer;
  g integer := 0;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  if r.login_day is not null and r.login_day >= today then
    return public.economy_json(r, jsonb_build_object('reward', jsonb_build_object('gold', 0, 'gems', 0, 'streak', r.login_streak, 'already', true)));
  end if;

  s := case when r.login_day = today - 1 then r.login_streak + 1 else 1 end;
  if s % 7 = 0 then g := 10; end if;
  update public.profiles
     set login_day = today, login_streak = s,
         gold = least(gold + 50, 9999999), gems = least(gems + g, 9999999)
   where id = uid
  returning * into r;

  return public.economy_json(r, jsonb_build_object('reward', jsonb_build_object('gold', 50, 'gems', g, 'streak', s, 'already', false)));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7) Oyun ödülü. Miktarı sunucu belirler; oyunlardan günde en çok 400 altın.
--    win/lose: tek kişilik · online-win/online-draw/online-lose: çevrimiçi · local: aynı cihazda iki kişilik
-- ---------------------------------------------------------------------------
create or replace function public.award_game(p_outcome text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Istanbul')::date;
  amt integer;
  earned integer;
  give integer;
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  amt := case p_outcome
    when 'win' then 20 when 'lose' then 5
    when 'online-win' then 35 when 'online-draw' then 15 when 'online-lose' then 10
    when 'local' then 10
    else null end;
  if amt is null then raise exception 'bad_outcome' using errcode = '22023'; end if;

  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  earned := case when r.game_day = today then r.game_gold else 0 end;
  give := greatest(0, least(amt, 400 - earned));

  update public.profiles
     set gold = least(gold + give, 9999999), game_day = today, game_gold = earned + give
   where id = uid
  returning * into r;

  return public.economy_json(r, jsonb_build_object('awarded', give));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8) Haftalık liderlik elması: Hangisi Daha Fazla? (hl) ve Gizemli Futbolcu (mystery) tablolarında biten haftanın
--    (Pazartesi–Pazar, İstanbul) en iyi skorlarına göre ilk 3'e 15 / 10 / 5 elmas. Her tablo ve hafta için bir kez.
--    Son 4 haftaya bakılır: o hafta giriş yapmayan oyuncu ödülünü sonra alır.
-- ---------------------------------------------------------------------------
create or replace function public.claim_leaderboard_rewards()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Istanbul')::date;
  this_week date := date_trunc('week', today)::date;
  ws date;
  b text;
  tbl text;
  my_rank integer;
  g integer;
  awards jsonb := '[]'::jsonb;
  total integer := 0;
  n integer;
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;

  foreach b in array array['hl', 'mystery'] loop
    tbl := case b when 'hl' then 'hl_leaderboard' else 'mystery_leaderboard' end;
    for k in 1..4 loop
      ws := this_week - 7 * k;
      execute format($q$
        with g as (
          select s.user_id, max(s.score) as best
          from %I s
          where (s.played_at at time zone 'Europe/Istanbul')::date between $1 and $1 + 6
          group by s.user_id
        ), rk as (
          select g.user_id, rank() over (order by g.best desc)::int as pos from g where g.best > 0
        )
        select pos from rk where user_id = $2
      $q$, tbl) into my_rank using ws, uid;
      if my_rank is null or my_rank > 3 then continue; end if;
      g := (array[15, 10, 5])[my_rank];
      insert into public.economy_awards (user_id, award_key, gems)
      values (uid, 'lb:' || b || ':' || ws::text, g)
      on conflict do nothing;
      get diagnostics n = row_count;
      if n > 0 then
        total := total + g;
        awards := awards || jsonb_build_object('board', b, 'week', ws, 'rank', my_rank, 'gems', g);
      end if;
    end loop;
  end loop;

  if total > 0 then
    update public.profiles set gems = least(gems + total, 9999999) where id = uid returning * into r;
  end if;
  return public.economy_json(r, jsonb_build_object('awards', awards));
end;
$$;

-- ---------------------------------------------------------------------------
-- 9) Satın alma: fiyat katalogdan, bakiye yetmezse hata. Joker ürünleri joker sayısını artırır (006),
--    diğer ürünler bir kez alınır.
-- ---------------------------------------------------------------------------
create or replace function public.buy_item(p_item text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  it public.shop_items;
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  select * into it from public.shop_items where id = p_item and active;
  if not found then raise exception 'unknown_item' using errcode = '22023'; end if;

  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  if it.kind <> 'joker' and exists (select 1 from public.user_items where user_id = uid and item_id = it.id) then
    raise exception 'already_owned' using errcode = 'P0001';
  end if;
  if (it.currency = 'gold' and r.gold < it.price) or (it.currency = 'gem' and r.gems < it.price) then
    raise exception 'insufficient' using errcode = 'P0001';
  end if;
  if it.kind = 'joker' and ((it.joker_kind = 'freeze' and r.joker_freeze + it.joker_qty > 9999) or (it.joker_kind = 'letter' and r.joker_letter + it.joker_qty > 9999)) then
    raise exception 'joker_limit' using errcode = 'P0001';
  end if;

  update public.profiles
     set gold = gold - case when it.currency = 'gold' then it.price else 0 end,
         gems = gems - case when it.currency = 'gem' then it.price else 0 end,
         joker_freeze = joker_freeze + case when it.joker_kind = 'freeze' then it.joker_qty else 0 end,
         joker_letter = joker_letter + case when it.joker_kind = 'letter' then it.joker_qty else 0 end
   where id = uid
  returning * into r;
  if it.kind <> 'joker' then
    insert into public.user_items (user_id, item_id, currency, price) values (uid, it.id, it.currency, it.price);
  end if;

  return public.economy_json(r, jsonb_build_object('bought', it.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- 10) Görünüm: çerçeve, rozet, isim efekti takma/çıkarma. Boş değer = çıkar. Yalnızca sahip olunan ürün takılır.
-- ---------------------------------------------------------------------------
create or replace function public.set_look(p_frame text, p_badge text, p_fx text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  f text := nullif(trim(coalesce(p_frame, '')), '');
  b text := nullif(trim(coalesce(p_badge, '')), '');
  x text := nullif(trim(coalesce(p_fx, '')), '');
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if f is not null and not exists (select 1 from public.user_items where user_id = uid and item_id = 'frame:' || f) then
    raise exception 'not_owned' using errcode = 'P0001';
  end if;
  if b is not null and not exists (select 1 from public.user_items where user_id = uid and item_id = 'badge:' || b) then
    raise exception 'not_owned' using errcode = 'P0001';
  end if;
  if x is not null and not exists (select 1 from public.user_items where user_id = uid and item_id = 'namefx:' || x) then
    raise exception 'not_owned' using errcode = 'P0001';
  end if;

  update public.profiles set frame_id = f, badge_id = b, name_fx = x where id = uid returning * into r;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  return public.economy_json(r);
end;
$$;

-- ---------------------------------------------------------------------------
-- 11) Avatar seçimi (005'teki fonksiyonun yerine): mağaza avatarları yalnızca satın alındıysa seçilebilir.
-- ---------------------------------------------------------------------------
create or replace function public.set_profile_choices(p_avatar text, p_team text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  a text := nullif(trim(coalesce(p_avatar, '')), '');
  t text := nullif(trim(coalesce(p_team, '')), '');
  r public.profiles;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if a is not null and a !~ '^[a-z0-9-]{1,24}$' then raise exception 'bad_avatar' using errcode = '22023'; end if;
  if t is not null and t !~ '^Q[0-9]{1,12}$' then raise exception 'bad_team' using errcode = '22023'; end if;
  if a is not null
     and exists (select 1 from public.shop_items where kind = 'avatar' and ref = a)
     and not exists (select 1 from public.user_items where user_id = uid and item_id = 'avatar:' || a) then
    raise exception 'not_owned' using errcode = 'P0001';
  end if;

  update public.profiles
     set avatar_id = a, favorite_team = t, onboarded_at = coalesce(onboarded_at, now())
   where id = uid
  returning * into r;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;

  return jsonb_build_object('avatar_id', r.avatar_id, 'favorite_team', r.favorite_team, 'onboarded_at', r.onboarded_at);
end;
$$;

revoke all on function public.economy_state() from public, anon;
revoke all on function public.claim_daily_login() from public, anon;
revoke all on function public.award_game(text) from public, anon;
revoke all on function public.claim_leaderboard_rewards() from public, anon;
revoke all on function public.buy_item(text) from public, anon;
revoke all on function public.set_look(text, text, text) from public, anon;
revoke all on function public.set_profile_choices(text, text) from public, anon;
grant execute on function public.economy_state() to authenticated;
grant execute on function public.claim_daily_login() to authenticated;
grant execute on function public.award_game(text) to authenticated;
grant execute on function public.claim_leaderboard_rewards() to authenticated;
grant execute on function public.buy_item(text) to authenticated;
grant execute on function public.set_look(text, text, text) to authenticated;
grant execute on function public.set_profile_choices(text, text) to authenticated;

-- Profil satırı herkese okunur (001); yeni sütunları da okuma izni kapsasın.
grant select on public.profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 12) Liderlik tablosu sorgusu artık çerçeve, rozet ve isim efektini de döndürür (dönüş tipi değiştiği için önce silinir).
-- ---------------------------------------------------------------------------
drop function if exists public.leaderboard_profiles(text, integer);

create or replace function public.leaderboard_profiles(p_board text, p_limit integer default 20)
returns table (
  user_id uuid,
  display_name text,
  best integer,
  best_at timestamptz,
  last_score integer,
  games integer,
  total bigint,
  days jsonb,
  rank_all integer,
  rank_week integer,
  rank_day integer,
  avatar_id text,
  favorite_team text,
  frame_id text,
  badge_id text,
  name_fx text
)
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  tbl text;
begin
  if p_board = 'hl' then tbl := 'hl_leaderboard';
  elsif p_board = 'mystery' then tbl := 'mystery_leaderboard';
  else raise exception 'unknown board %', p_board;
  end if;
  p_limit := least(greatest(coalesce(p_limit, 20), 1), 100);

  return query execute format($q$
    with t as (
      select (now() at time zone 'Europe/Istanbul')::date as today
    ),
    g as (
      select s.user_id, s.score, s.played_at, (s.played_at at time zone 'Europe/Istanbul')::date as d
      from %I s
    ),
    agg as (
      select g.user_id,
             max(g.score) as best,
             (array_agg(g.played_at order by g.score desc, g.played_at asc))[1] as best_at,
             (array_agg(g.score order by g.played_at desc))[1] as last_score,
             count(*)::int as games,
             sum(g.score)::bigint as total,
             max(g.score) filter (where g.d >= date_trunc('week', t.today)::date) as wbest,
             max(g.score) filter (where g.d = t.today) as dbest
      from g cross join t
      group by g.user_id
    ),
    ranked as (
      select a.*,
             rank() over (order by a.best desc)::int as r_all,
             rank() over (order by a.wbest desc nulls last)::int as r_week,
             rank() over (order by a.dbest desc nulls last)::int as r_day,
             row_number() over (order by a.best desc, a.best_at asc) as n_all,
             row_number() over (order by a.wbest desc nulls last, a.best_at asc) as n_week,
             row_number() over (order by a.dbest desc nulls last, a.best_at asc) as n_day
      from agg a
    ),
    picked as (
      select * from ranked r
      where r.n_all <= $1
         or (r.wbest is not null and r.n_week <= $1)
         or (r.dbest is not null and r.n_day <= $1)
         or r.user_id = auth.uid()
    )
    select p.user_id,
           coalesce(pr.display_name, 'Oyuncu'),
           p.best, p.best_at, p.last_score, p.games, p.total,
           coalesce((
             select jsonb_object_agg(x.d::text, jsonb_build_object('best', x.best, 'at', x.first_at, 'games', x.games, 'correct', x.correct))
             from (
               select g2.d, max(g2.score) as best,
                      (array_agg(g2.played_at order by g2.score desc, g2.played_at asc))[1] as first_at,
                      count(*)::int as games, sum(g2.score)::int as correct
               from g g2 cross join t
               where g2.user_id = p.user_id and g2.d >= date_trunc('week', t.today)::date - 7
               group by g2.d
             ) x
           ), '{}'::jsonb),
           p.r_all,
           case when p.wbest is null then null else p.r_week end,
           case when p.dbest is null then null else p.r_day end,
           pr.avatar_id,
           pr.favorite_team,
           pr.frame_id,
           pr.badge_id,
           pr.name_fx
    from picked p
    left join public.profiles pr on pr.id = p.user_id
    order by p.best desc, p.best_at asc
  $q$, tbl) using p_limit;
end;
$$;

grant execute on function public.leaderboard_profiles(text, integer) to anon, authenticated;

-- Sunucu yeni fonksiyonları hemen görsün (PostgREST şema önbelleği)
notify pgrst, 'reload schema';
