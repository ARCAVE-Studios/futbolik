-- futbolik: profil seçimleri (avatar + tutulan takım) ve kayıt sonrası karşılama adımı.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001_auth_leaderboards.sql daha önce çalıştırılmış olmalı (profiles tablosu).
--
-- avatar_id     : uygulamadaki hazır avatarlardan birinin kimliği (src/data/profileOptions.ts). Resim yüklenmez.
-- favorite_team : tutulan takımın Wikidata kimliği (ör. Q495299), uygulamadaki büyük takımlar listesinden.
-- onboarded_at  : kullanıcı karşılama adımını tamamladı (ya da geçti); doluysa adım bir daha sorulmaz.

-- ---------------------------------------------------------------------------
-- 1) Yeni sütunlar
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists avatar_id text;
alter table public.profiles add column if not exists favorite_team text;
alter table public.profiles add column if not exists onboarded_at timestamptz;

alter table public.profiles drop constraint if exists profiles_avatar_id_format;
alter table public.profiles add constraint profiles_avatar_id_format
  check (avatar_id is null or avatar_id ~ '^[a-z0-9-]{1,24}$');
alter table public.profiles drop constraint if exists profiles_favorite_team_format;
alter table public.profiles add constraint profiles_favorite_team_format
  check (favorite_team is null or favorite_team ~ '^Q[0-9]{1,12}$');

-- ---------------------------------------------------------------------------
-- 2) Seçimleri kaydetme: kullanıcı yalnızca kendi profilini, yalnızca bu fonksiyonla değiştirir.
--    Boş değer = seçim yok. Biçim sütun kurallarıyla da denetlenir.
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

  update public.profiles
     set avatar_id = a, favorite_team = t, onboarded_at = coalesce(onboarded_at, now())
   where id = uid
  returning * into r;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;

  return jsonb_build_object('avatar_id', r.avatar_id, 'favorite_team', r.favorite_team, 'onboarded_at', r.onboarded_at);
end;
$$;

revoke all on function public.set_profile_choices(text, text) from public, anon;
grant execute on function public.set_profile_choices(text, text) to authenticated;

-- Profil satırı zaten herkese okunur (001); yeni sütunları da okuma izni kapsasın.
grant select on public.profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Liderlik tablosu sorgusu artık avatar ve takımı da döndürür (dönüş tipi değiştiği için önce silinir).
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
  favorite_team text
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
           pr.favorite_team
    from picked p
    left join public.profiles pr on pr.id = p.user_id
    order by p.best desc, p.best_at asc
  $q$, tbl) using p_limit;
end;
$$;

grant execute on function public.leaderboard_profiles(text, integer) to anon, authenticated;
