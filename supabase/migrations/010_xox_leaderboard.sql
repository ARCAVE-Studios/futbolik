-- futbolik: Futbol X-O-X online liderlik tablosu (galibiyet sayısı; günlük / haftalık / tüm zamanlar).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001, 002, 005, 007 ve 008 daha önce çalıştırılmış olmalı (profiles, duel_rooms, avatar/görünüm sütunları, 'xox' odaları).
--
-- Online X-O-X maçı iki oyuncunun tarayıcısı arasında oynanır; sunucu maçı görmez. Bu yüzden maç bitince iki oyuncu da
-- kendi sonucunu (win / lose / draw) bildirir ve sonuç şöyle sayılır:
--   * İki bildirim uyuşuyorsa (biri win, öbürü lose ya da ikisi de draw) sayılır.
--   * Yalnızca biri bildirdiyse (ör. kaybeden sayfayı kapattı ya da bağlantısı koptu) o bildirim sayılır.
--   * Bildirimler çelişiyorsa (ikisi de "kazandım" diyor) o maç kimseye sayılmaz.
-- Yalnızca o odanın iki üyesi, yalnızca 'xox' odası için ve oda başına sırayla artan maç numarasıyla bildirebilir;
-- aynı maç için ikinci bildirim yok sayılır. Bir kullanıcı en sık 10 saniyede bir yeni maç bildirebilir.

-- ---------------------------------------------------------------------------
-- 1) Maç sonuçları: online maç başına bir satır (oda kodu + oda kuruluş anı + odadaki kaçıncı maç)
-- ---------------------------------------------------------------------------
create table if not exists public.xox_matches (
  id bigint generated always as identity primary key,
  room_code text not null,
  room_created timestamptz not null,
  game integer not null check (game between 0 and 500),
  host_id uuid not null references public.profiles (id) on delete cascade,
  guest_id uuid not null references public.profiles (id) on delete cascade,
  host_report text check (host_report in ('win', 'lose', 'draw')),
  guest_report text check (guest_report in ('win', 'lose', 'draw')),
  host_at timestamptz,
  guest_at timestamptz,
  played_at timestamptz not null default now(),
  unique (room_code, room_created, game)
);

create index if not exists xox_matches_host_idx on public.xox_matches (host_id, played_at desc);
create index if not exists xox_matches_guest_idx on public.xox_matches (guest_id, played_at desc);
create index if not exists xox_matches_played_idx on public.xox_matches (played_at desc);

alter table public.xox_matches enable row level security;
-- Tabloya doğrudan erişim yok: yazma report_xox_result, okuma xox_leaderboard ile.
revoke all on public.xox_matches from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Sonuç bildirme (maç sonu ekranı açılınca istemci bir kez çağırır)
-- ---------------------------------------------------------------------------
create or replace function public.report_xox_result(p_code text, p_game integer, p_result text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.duel_rooms;
  m public.xox_matches;
  is_host boolean;
  prev integer;
  last_at timestamptz;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if p_result is null or p_result not in ('win', 'lose', 'draw') then raise exception 'bad_result' using errcode = '22023'; end if;
  if p_game is null or p_game < 0 or p_game > 500 then raise exception 'bad_game' using errcode = '22023'; end if;

  select * into r from public.duel_rooms where code = upper(coalesce(p_code, ''));
  if not found or r.mode <> 'xox' or r.guest_id is null or uid not in (r.host_id, r.guest_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  is_host := uid = r.host_id;

  -- Aynı odanın aynı maçı için eşzamanlı iki bildirim sırayla işlensin
  perform pg_advisory_xact_lock(hashtext('futbolik.xox:' || r.code));

  select * into m from public.xox_matches
   where room_code = r.code and room_created = r.created_at and game = p_game
   for update;

  if found then
    if is_host and m.host_report is null then
      update public.xox_matches set host_report = p_result, host_at = now() where id = m.id;
    elsif not is_host and m.guest_report is null then
      update public.xox_matches set guest_report = p_result, guest_at = now() where id = m.id;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  -- Yeni maç: numaralar odada sırayla artar (atlanarak uydurma maç eklenemez)
  select max(game) into prev from public.xox_matches where room_code = r.code and room_created = r.created_at;
  if prev is not null and p_game > prev + 1 then raise exception 'bad_game' using errcode = '22023'; end if;
  if prev is null and p_game > 3 then raise exception 'bad_game' using errcode = '22023'; end if;

  -- Hız sınırı: bu kullanıcının açtığı son maçtan en az 10 sn sonra
  select max(case when host_id = uid then host_at else guest_at end) into last_at
    from public.xox_matches
   where (host_id = uid or guest_id = uid) and played_at > now() - interval '1 minute';
  if last_at is not null and last_at > now() - interval '10 seconds' then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.xox_matches (room_code, room_created, game, host_id, guest_id, host_report, guest_report, host_at, guest_at)
  values (r.code, r.created_at, p_game, r.host_id, r.guest_id,
          case when is_host then p_result end, case when is_host then null else p_result end,
          case when is_host then now() end, case when is_host then null else now() end);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.report_xox_result(text, integer, text) from public, anon;
grant execute on function public.report_xox_result(text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Tablo sorgusu: oyuncu başına galibiyet / mağlubiyet / beraberlik (tüm zamanlar, bu hafta, bugün; İstanbul saati)
--    Sıralama galibiyete göre, eşitlikte az mağlubiyet önde; eşit olanlar aynı sırayı paylaşır.
--    Her dönemin ilk p_limit oyuncusu + giriş yapan kullanıcı döner.
-- ---------------------------------------------------------------------------
create or replace function public.xox_leaderboard(p_limit integer default 20)
returns table (
  user_id uuid,
  display_name text,
  wins integer, losses integer, draws integer,
  w_wins integer, w_losses integer, w_draws integer,
  d_wins integer, d_losses integer, d_draws integer,
  last_at timestamptz,
  rank_all integer,
  rank_week integer,
  rank_day integer,
  avatar_id text,
  favorite_team text,
  frame_id text,
  badge_id text,
  name_fx text
)
language sql
stable
security definer
set search_path = public
as $$
  with lim as (select least(greatest(coalesce(p_limit, 20), 1), 100) as n),
  t as (select (now() at time zone 'Europe/Istanbul')::date as today),
  sides as (
    select host_id as uid, host_report as mine, guest_report as theirs, played_at from public.xox_matches
    union all
    select guest_id, guest_report, host_report, played_at from public.xox_matches
  ),
  o as (
    select s.uid, s.played_at, (s.played_at at time zone 'Europe/Istanbul')::date as d,
           case
             when s.mine is null then case s.theirs when 'win' then 'L' when 'lose' then 'W' when 'draw' then 'D' end
             when s.mine = 'win'  and coalesce(s.theirs, 'lose') = 'lose' then 'W'
             when s.mine = 'lose' and coalesce(s.theirs, 'win')  = 'win'  then 'L'
             when s.mine = 'draw' and coalesce(s.theirs, 'draw') = 'draw' then 'D'
           end as res
    from sides s
  ),
  agg as (
    select o.uid,
           count(*) filter (where res = 'W')::int as wins,
           count(*) filter (where res = 'L')::int as losses,
           count(*) filter (where res = 'D')::int as draws,
           count(*) filter (where res = 'W' and o.d >= date_trunc('week', t.today)::date)::int as w_wins,
           count(*) filter (where res = 'L' and o.d >= date_trunc('week', t.today)::date)::int as w_losses,
           count(*) filter (where res = 'D' and o.d >= date_trunc('week', t.today)::date)::int as w_draws,
           count(*) filter (where res = 'W' and o.d = t.today)::int as d_wins,
           count(*) filter (where res = 'L' and o.d = t.today)::int as d_losses,
           count(*) filter (where res = 'D' and o.d = t.today)::int as d_draws,
           count(*) filter (where o.d >= date_trunc('week', t.today)::date)::int as w_games,
           count(*) filter (where o.d = t.today)::int as d_games,
           max(o.played_at) as last_at
    from o cross join t
    where o.res is not null
    group by o.uid
  ),
  ranked as (
    select a.*,
           rank() over (order by a.wins desc, a.losses asc)::int as r_all,
           rank() over (order by a.w_wins desc, a.w_losses asc)::int as r_week,
           rank() over (order by a.d_wins desc, a.d_losses asc)::int as r_day,
           row_number() over (order by a.wins desc, a.losses asc, a.last_at asc) as n_all,
           row_number() over (order by a.w_wins desc, a.w_losses asc, a.last_at asc) as n_week,
           row_number() over (order by a.d_wins desc, a.d_losses asc, a.last_at asc) as n_day
    from agg a
  )
  select r.uid,
         coalesce(pr.display_name, 'Oyuncu'),
         r.wins, r.losses, r.draws,
         r.w_wins, r.w_losses, r.w_draws,
         r.d_wins, r.d_losses, r.d_draws,
         r.last_at,
         r.r_all,
         case when r.w_games > 0 then r.r_week end,
         case when r.d_games > 0 then r.r_day end,
         pr.avatar_id, pr.favorite_team, pr.frame_id, pr.badge_id, pr.name_fx
  from ranked r
  cross join lim
  left join public.profiles pr on pr.id = r.uid
  where r.n_all <= lim.n
     or (r.w_games > 0 and r.n_week <= lim.n)
     or (r.d_games > 0 and r.n_day <= lim.n)
     or r.uid = auth.uid()
  order by r.wins desc, r.losses asc;
$$;

revoke all on function public.xox_leaderboard(integer) from public;
grant execute on function public.xox_leaderboard(integer) to anon, authenticated;

-- Sunucu yeni fonksiyonları hemen görsün (PostgREST şema önbelleği)
notify pgrst, 'reload schema';
