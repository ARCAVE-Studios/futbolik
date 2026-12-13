-- futbolik: "Rakip Bul" otomatik eşleştirme (tüm online modlar).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 002_duel_rooms.sql ve 003_quiz_rooms.sql daha önce çalıştırılmış olmalı.
--
-- Nasıl çalışır:
--   * Oyuncu "Rakip bul"a basınca istemci find_match(mod, sürüm) fonksiyonunu ~2 saniyede bir çağırır.
--     Her çağrı oyuncuyu kuyruğa yazar / kuyruktaki kaydını tazeler (canlılık sinyali).
--   * Aynı modda ve aynı uygulama/veri sürümünde bekleyen başka biri varsa fonksiyon hemen bir duel_rooms odası
--     kurar: önce bekleyen oyuncu ev sahibi (1. oyuncu), yeni gelen konuk (2. oyuncu) olur. Konuk odayı hemen
--     alır; ev sahibi bir sonraki çağrısında alır. Oyun bundan sonra oda kodlu oyunla tamamen aynıdır
--     (aynı "duel:<KOD>" Realtime kanalı ve aynı yetki kuralları).
--   * Eşleştirme mod başına bir kilitle (advisory lock) sırayla yapılır: aynı anda gelen iki oyuncu birbirini
--     kaçırmaz, bir oyuncu iki odaya düşmez.
--   * 15 saniyedir sinyal vermeyen (sekmeyi kapatan) oyuncu eşleştirilmez ve kuyruktan silinir.
--   * Vazgeçen oyuncu cancel_match() ile çıkar; o anda eşleşmişse oda kapatılır, rakibi yeniden aramaya döner.
-- Tabloya istemciden doğrudan erişim yoktur; yalnızca bu fonksiyonlar kullanılır.

-- ---------------------------------------------------------------------------
-- 1) Kuyruk
-- ---------------------------------------------------------------------------
create table if not exists public.match_queue (
  user_id uuid primary key references auth.users (id) on delete cascade,
  mode text not null check (mode in ('teams', 'teamNat', 'yakin')),
  -- İki tarafın aynı uygulama/veri sürümünü kullandığını garanti eder (farklı sürümler eşleşmez)
  ver text not null check (length(ver) between 1 and 200),
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  -- Eşleşince ev sahibi olacak oyuncunun kaydına oda kodu yazılır
  room_code text references public.duel_rooms (code) on delete set null
);

create index if not exists match_queue_mode_idx on public.match_queue (mode, ver, joined_at) where room_code is null;

alter table public.match_queue enable row level security;
revoke all on public.match_queue from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Yardımcı: benzersiz oda kodu ile oda kur (ev sahibi + konuk hazır, durum 'playing')
-- ---------------------------------------------------------------------------
create or replace function public.mm_create_room(p_mode text, p_host uuid, p_guest uuid)
returns public.duel_rooms
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
  r public.duel_rooms;
  tries int := 0;
begin
  -- İki oyuncunun önceki açık odaları kapanır (create_duel_room ile aynı davranış)
  update public.duel_rooms set status = 'closed' where host_id in (p_host, p_guest) and status <> 'closed';
  loop
    tries := tries + 1;
    c := '';
    for i in 1..5 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      insert into public.duel_rooms (code, mode, host_id, guest_id, status)
        values (c, p_mode, p_host, p_guest, 'playing') returning * into r;
      return r;
    exception when unique_violation then
      if tries >= 20 then raise exception 'code_space_full'; end if;
    end;
  end loop;
end;
$$;

revoke all on function public.mm_create_room(text, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Rakip ara / kuyrukta bekle
--    Dönüş: { "status": "waiting" }  ya da  { "status": "matched", "room": <duel_room_json> }
-- ---------------------------------------------------------------------------
create or replace function public.find_match(p_mode text, p_ver text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  me public.match_queue;
  opp public.match_queue;
  r public.duel_rooms;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if p_mode is null or p_mode not in ('teams', 'teamNat', 'yakin') then raise exception 'bad_mode' using errcode = '22023'; end if;
  if p_ver is null or length(p_ver) not between 1 and 200 then raise exception 'bad_version' using errcode = '22023'; end if;

  -- Aynı moddaki eşleştirmeler sırayla yapılır (aynı anda gelen iki oyuncu birbirini kaçırmasın)
  perform pg_advisory_xact_lock(hashtext('futbolik.match:' || p_mode));

  -- Eski kayıtları temizle: sinyal vermeyen bekleyenler, alınmamış eşleşmeler, süresi dolmuş odalar
  delete from public.match_queue
   where (room_code is null and seen_at < now() - interval '15 seconds')
      or (room_code is not null and seen_at < now() - interval '2 minutes');
  delete from public.duel_rooms where expires_at < now();

  select * into me from public.match_queue where user_id = uid for update;

  -- Ben beklerken biri beni buldu: odam hazır, ev sahibiyim
  if found and me.room_code is not null then
    delete from public.match_queue where user_id = uid;
    select * into r from public.duel_rooms where code = me.room_code;
    if found and r.status <> 'closed' and r.host_id = uid then
      return jsonb_build_object('status', 'matched', 'room', public.duel_room_json(r, 'host'));
    end if;
    me := null; -- oda kapanmış (rakip vazgeçmiş): aramaya devam
  end if;

  -- Bekleyen en eski uygun rakip
  select * into opp from public.match_queue
   where mode = p_mode and ver = p_ver and user_id <> uid and room_code is null
     and seen_at > now() - interval '15 seconds'
   order by joined_at
   limit 1
   for update;

  if found then
    r := public.mm_create_room(p_mode, opp.user_id, uid);
    update public.match_queue set room_code = r.code, seen_at = now() where user_id = opp.user_id;
    delete from public.match_queue where user_id = uid;
    return jsonb_build_object('status', 'matched', 'room', public.duel_room_json(r, 'guest'));
  end if;

  -- Rakip yok: kuyruğa gir ya da kaydı tazele (mod/sürüm değiştiyse sıra baştan)
  insert into public.match_queue as q (user_id, mode, ver)
    values (uid, p_mode, p_ver)
  on conflict (user_id) do update
    set seen_at = now(),
        room_code = null,
        joined_at = case when q.mode = excluded.mode and q.ver = excluded.ver and q.room_code is null then q.joined_at else now() end,
        mode = excluded.mode,
        ver = excluded.ver;

  return jsonb_build_object('status', 'waiting');
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Aramadan vazgeç. O anda eşleşmiş ama oda alınmamışsa oda kapatılır (rakip yeniden aramaya döner).
-- ---------------------------------------------------------------------------
create or replace function public.cancel_match()
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  me public.match_queue;
begin
  if uid is null then return; end if;
  delete from public.match_queue where user_id = uid returning * into me;
  if me.room_code is not null then
    update public.duel_rooms set status = 'closed' where code = me.room_code and host_id = uid;
  end if;
end;
$$;

revoke all on function public.find_match(text, text) from public, anon;
revoke all on function public.cancel_match() from public, anon;
grant execute on function public.find_match(text, text) to authenticated;
grant execute on function public.cancel_match() to authenticated;
