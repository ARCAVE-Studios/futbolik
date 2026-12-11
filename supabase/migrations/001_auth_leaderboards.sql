-- FutbolIQ: Google girişi için profiller + çevrimiçi liderlik tabloları.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.

-- ---------------------------------------------------------------------------
-- 1) Profiller
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Oyuncu' check (char_length(display_name) between 1 and 40),
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: herkes okur" on public.profiles;
create policy "profiles: herkes okur" on public.profiles
  for select to anon, authenticated using (true);

drop policy if exists "profiles: kendi profilini günceller" on public.profiles;
create policy "profiles: kendi profilini günceller" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Yeni kullanıcı kaydolunca profilini oluşturur (Google'dan gelen ad ve resim).
-- E-posta adresi hiçbir zaman profile ya da tabloya yazılmaz.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
                  'Oyuncu'), 40),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Bu betikten önce kaydolmuş kullanıcılar için de profil oluştur.
insert into public.profiles (id, display_name, avatar_url)
select u.id,
       left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
                     nullif(trim(u.raw_user_meta_data ->> 'name'), ''), 'Oyuncu'), 40),
       u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2) Liderlik tabloları: her bitmiş oyun bir satır
--    hl_leaderboard      = Hangisi Daha Fazla? (score = seri)
--    mystery_leaderboard = Gizemli Futbolcu    (score = puan, 0–40)
-- ---------------------------------------------------------------------------
create table if not exists public.hl_leaderboard (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  score integer not null check (score between 0 and 10000),
  played_at timestamptz not null default now()
);

create table if not exists public.mystery_leaderboard (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  score integer not null check (score between 0 and 40),
  played_at timestamptz not null default now()
);

create index if not exists hl_leaderboard_user_idx on public.hl_leaderboard (user_id, played_at desc);
create index if not exists hl_leaderboard_played_idx on public.hl_leaderboard (played_at desc);
create index if not exists mystery_leaderboard_user_idx on public.mystery_leaderboard (user_id, played_at desc);
create index if not exists mystery_leaderboard_played_idx on public.mystery_leaderboard (played_at desc);

alter table public.hl_leaderboard enable row level security;
alter table public.mystery_leaderboard enable row level security;

drop policy if exists "hl: herkes okur" on public.hl_leaderboard;
create policy "hl: herkes okur" on public.hl_leaderboard
  for select to anon, authenticated using (true);
drop policy if exists "hl: giriş yapan kendi skorunu ekler" on public.hl_leaderboard;
create policy "hl: giriş yapan kendi skorunu ekler" on public.hl_leaderboard
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "mystery: herkes okur" on public.mystery_leaderboard;
create policy "mystery: herkes okur" on public.mystery_leaderboard
  for select to anon, authenticated using (true);
drop policy if exists "mystery: giriş yapan kendi skorunu ekler" on public.mystery_leaderboard;
create policy "mystery: giriş yapan kendi skorunu ekler" on public.mystery_leaderboard
  for insert to authenticated with check (user_id = auth.uid());

-- Satır eklenirken ad/resim istemciden değil profilden alınır, tarih sunucu saatidir
-- (başkasının adıyla ya da geçmiş tarihli skor yazılamaz).
create or replace function public.leaderboard_fill_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select p.display_name, p.avatar_url into new.display_name, new.avatar_url
  from public.profiles p where p.id = new.user_id;
  new.display_name := coalesce(new.display_name, 'Oyuncu');
  new.played_at := now();
  return new;
end;
$$;

drop trigger if exists hl_leaderboard_fill on public.hl_leaderboard;
create trigger hl_leaderboard_fill before insert on public.hl_leaderboard
  for each row execute function public.leaderboard_fill_row();
drop trigger if exists mystery_leaderboard_fill on public.mystery_leaderboard;
create trigger mystery_leaderboard_fill before insert on public.mystery_leaderboard
  for each row execute function public.leaderboard_fill_row();

-- Supabase varsayılan olarak tüm yetkileri verir; yalnızca gerekenleri bırak.
revoke all on public.profiles, public.hl_leaderboard, public.mystery_leaderboard from anon, authenticated;
grant select on public.profiles, public.hl_leaderboard, public.mystery_leaderboard to anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
grant insert (user_id, score) on public.hl_leaderboard, public.mystery_leaderboard to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Tablo sorgusu: oyuncu başına özet (tüm zamanlar / bu hafta / bugün, İstanbul saatiyle)
--    Her dönemin ilk p_limit oyuncusu + giriş yapan kullanıcı döner. Sıralar sunucuda hesaplanır;
--    eşit skorlar aynı sırayı paylaşır (1, 1, 3 …).
-- ---------------------------------------------------------------------------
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
  rank_day integer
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
           case when p.dbest is null then null else p.r_day end
    from picked p
    left join public.profiles pr on pr.id = p.user_id
    order by p.best desc, p.best_at asc
  $q$, tbl) using p_limit;
end;
$$;

grant execute on function public.leaderboard_profiles(text, integer) to anon, authenticated;
