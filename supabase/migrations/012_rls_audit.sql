-- futbolik: veri tabanı güvenlik denetimi (Row Level Security + yetkiler).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001–011 daha önce çalıştırılmış olmalı. En sonda çalıştırın: sonraki bir betik profiles tablosuna yeniden
-- "grant select on public.profiles" verirse bu betiği tekrar çalıştırın.
--
-- Denetim sonucu (Aralık 2026):
--   * public şemasındaki 9 tablonun hepsinde RLS zaten açıktı; RLS'i kapalı tablo yoktu.
--   * Asıl açık: profiles tablosu herkese (giriş yapmamış ziyaretçiye bile) TÜM sütunlarıyla okunuyordu.
--     Başkasının altın/elmas bakiyesi, joker sayısı, giriş serisi ve günleri, oyun altını gibi kişiye özel
--     sütunlar okunabiliyordu. Bu betik okumayı liderlik tablosunda gereken herkese açık sütunlarla sınırlar.
--     Kullanıcı kendi bakiyesini/jokerlerini zaten economy_state() / joker_state() fonksiyonlarıyla alır.
--   * Supabase her yeni tabloyu ve fonksiyonu varsayılan olarak anon/authenticated rollerine açar. Bundan sonra
--     eklenecek bir tablo RLS'siz unutulursa veriler açıkta kalırdı: varsayılan yetkiler kapatılır ve
--     betiğin sonundaki denetim RLS'i kapalı bir tablo bulursa hata verip hiçbir şeyi değiştirmez.
--
-- Bu betik veri silmez, sütun ya da tablo değiştirmez; yalnızca yetkileri ve kuralları yeniden kurar.

-- ---------------------------------------------------------------------------
-- 1) Tüm tablolarda RLS açık (zaten açıktı; tekrar açmak zararsız)
-- ---------------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.hl_leaderboard      enable row level security;
alter table public.mystery_leaderboard enable row level security;
alter table public.duel_rooms          enable row level security;
alter table public.match_queue         enable row level security;
alter table public.shop_items          enable row level security;
alter table public.user_items          enable row level security;
alter table public.economy_awards      enable row level security;
alter table public.xox_matches         enable row level security;

-- ---------------------------------------------------------------------------
-- 2) profiles: herkes yalnızca herkese açık sütunları okur
--    Açık: ad, resim, avatar, takım, çerçeve/rozet/isim efekti (liderlik tablosu ve online rakip adı için),
--          onboarded_at ve intro_seen_at (uygulama giriş yapan kullanıcının kendi satırında okur).
--    Kapalı: gold, gems, joker_*, jokers_granted_at, economy_started_at, login_day, login_streak, game_day,
--            game_gold, created_at. Bunları yalnızca SECURITY DEFINER fonksiyonlar okur/yazar.
--    Güncelleme: kullanıcı yalnızca kendi satırında yalnızca display_name'i değiştirir (001 ile aynı).
-- ---------------------------------------------------------------------------
revoke all on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_url, avatar_id, favorite_team, frame_id, badge_id, name_fx,
              onboarded_at, intro_seen_at)
  on public.profiles to anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

drop policy if exists "profiles: herkes okur" on public.profiles;
create policy "profiles: herkes okur" on public.profiles
  for select to anon, authenticated using (true);

drop policy if exists "profiles: kendi profilini günceller" on public.profiles;
create policy "profiles: kendi profilini günceller" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Ekleme ve silme kuralı yok: profil yalnızca kayıt tetikleyicisiyle (handle_new_user) oluşur,
-- hesap silinince auth.users üzerinden birlikte silinir.

-- ---------------------------------------------------------------------------
-- 3) Diğer tabloların yetkileri (001–010'daki ile aynı; burada tek yerde yeniden kurulur)
-- ---------------------------------------------------------------------------
-- Liderlik: herkes okur, giriş yapan yalnızca kendi adına skor ekler (ad/tarih sunucuda doldurulur)
revoke all on public.hl_leaderboard, public.mystery_leaderboard from anon, authenticated;
grant select on public.hl_leaderboard, public.mystery_leaderboard to anon, authenticated;
grant insert (user_id, score) on public.hl_leaderboard, public.mystery_leaderboard to authenticated;

-- Düello odaları: yalnızca odanın iki üyesi okur; yazma yalnızca fonksiyonlarla
revoke all on public.duel_rooms from anon, authenticated;
grant select on public.duel_rooms to authenticated;

-- Mağaza kataloğu herkese açık; sahip olunan ürünler ve ödüller yalnızca sahibine
revoke all on public.shop_items from anon, authenticated;
grant select on public.shop_items to anon, authenticated;
revoke all on public.user_items, public.economy_awards from anon, authenticated;
grant select on public.user_items, public.economy_awards to authenticated;

-- Eşleştirme kuyruğu ve X-O-X maç kayıtları: istemciden doğrudan erişim yok (yalnızca fonksiyonlar)
revoke all on public.match_queue, public.xox_matches from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) Fonksiyonlar: ziyaretçi (anon) yalnızca iki liderlik sorgusunu çağırabilir
--    Postgres her fonksiyonu varsayılan olarak herkese (PUBLIC) açar. public şemasındaki kendi
--    fonksiyonlarımızın (eklenti fonksiyonları hariç) PUBLIC/anon yetkisi kaldırılır; giriş yapmış kullanıcı
--    fonksiyonları 002–011'de tek tek verilen yetkilerle çağırmaya devam eder.
--    Tetikleyici ve iç yardımcı fonksiyonlar (handle_new_user, leaderboard_fill_row, *_json, mm_create_room)
--    hiçbir istemci rolüne açık değildir.
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trigger
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.is_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end;
$$;

revoke execute on function public.duel_room_json(public.duel_rooms, text) from authenticated;
revoke execute on function public.mm_create_room(text, uuid, uuid) from authenticated;
revoke execute on function public.joker_json(public.profiles, boolean) from authenticated;
revoke execute on function public.economy_json(public.profiles, jsonb) from authenticated;

grant execute on function public.leaderboard_profiles(text, integer) to anon, authenticated;
grant execute on function public.xox_leaderboard(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) Bundan sonra oluşturulacak tablolar/fonksiyonlar kendiliğinden istemciye açılmasın
--    (Supabase varsayılanı: anon ve authenticated her yeni tabloda tüm yetkilere sahip olur).
--    Yeni bir tablo ya da fonksiyon gerektiğinde, 001–011'de olduğu gibi grant ile açıkça verilir.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) Denetim: aşağıdakilerden biri bulunursa betik hata verir ve yaptığı her şey geri alınır
--    * public şemasında RLS'i kapalı tablo
--      (RLS açık ama hiç kuralı olmayan tablo hata değildir: erişim tamamen kapalıdır; match_queue, xox_matches)
--    * search_path'i sabitlenmemiş SECURITY DEFINER fonksiyon (başka şemadaki nesneyle kandırılabilir)
--    * ziyaretçiye (anon) açık SECURITY DEFINER fonksiyon (xox_leaderboard dışında)
--    * profiles'ta kişiye özel bir sütunun anon/authenticated'a okunur olması
-- ---------------------------------------------------------------------------
do $$
declare
  bad text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into bad
    from pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p')
     and not c.relrowsecurity;
  if bad is not null then
    raise exception 'RLS kapalı tablo(lar): %', bad;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%');
  if bad is not null then
    raise exception 'search_path sabitlenmemiş SECURITY DEFINER fonksiyon(lar): %', bad;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosecdef
     and p.proname <> 'xox_leaderboard'
     and has_function_privilege('anon', p.oid, 'execute');
  if bad is not null then
    raise exception 'Ziyaretçiye açık SECURITY DEFINER fonksiyon(lar): %', bad;
  end if;

  select string_agg(a.attname, ', ') into bad
    from pg_attribute a
   where a.attrelid = 'public.profiles'::regclass
     and a.attnum > 0 and not a.attisdropped
     and a.attname in ('gold', 'gems', 'joker_freeze', 'joker_letter', 'joker_daily_on', 'jokers_granted_at',
                       'economy_started_at', 'login_day', 'login_streak', 'game_day', 'game_gold', 'created_at')
     and (has_column_privilege('anon', a.attrelid, a.attnum, 'select')
          or has_column_privilege('authenticated', a.attrelid, a.attnum, 'select'));
  if bad is not null then
    raise exception 'profiles tablosunda kişiye özel sütun(lar) herkese okunuyor: %', bad;
  end if;

  raise notice 'Güvenlik denetimi tamam: tüm tablolarda RLS açık, kişiye özel profil sütunları kapalı.';
end;
$$;

-- PostgREST şema önbelleğini yenile (yetki değişiklikleri hemen geçerli olsun)
notify pgrst, 'reload schema';
