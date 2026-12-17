-- futbolik: Saatli Bomba için online oyun (oda kodu ile arkadaşla + "Rakip bul").
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 002_duel_rooms.sql, 003_quiz_rooms.sql, 004_matchmaking.sql ve 008_xox_rooms.sql daha önce çalıştırılmış olmalı.
--
-- Yeni tablo ya da kanal yok: düello odaları (duel_rooms, "duel:<KOD>" Realtime kanalı ve yetki kuralları) ve
-- eşleştirme kuyruğu (match_queue) aynen kullanılır. Yalnızca oda moduna 'bomba' değeri eklenir.

-- 1) Tablolar: mod kısıtlarına 'bomba' eklenir
alter table public.duel_rooms drop constraint if exists duel_rooms_mode_check;
alter table public.duel_rooms add constraint duel_rooms_mode_check check (mode in ('teams', 'teamNat', 'yakin', 'xox', 'bomba'));

alter table public.match_queue drop constraint if exists match_queue_mode_check;
alter table public.match_queue add constraint match_queue_mode_check check (mode in ('teams', 'teamNat', 'yakin', 'xox', 'bomba'));

-- 2) Oda kurma: 'bomba' modunu da kabul eder (geri kalanı 008 ile aynı)
create or replace function public.create_duel_room(p_mode text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
  r public.duel_rooms;
  tries int := 0;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if p_mode is null or p_mode not in ('teams', 'teamNat', 'yakin', 'xox', 'bomba') then raise exception 'bad_mode' using errcode = '22023'; end if;

  -- Süresi dolmuş odaları temizle
  delete from public.duel_rooms where expires_at < now();

  if (select count(*) from public.duel_rooms where host_id = uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  update public.duel_rooms set status = 'closed' where host_id = uid and status <> 'closed';

  loop
    tries := tries + 1;
    c := '';
    for i in 1..5 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      insert into public.duel_rooms (code, mode, host_id) values (c, p_mode, uid) returning * into r;
      exit;
    exception when unique_violation then
      if tries >= 20 then raise exception 'code_space_full'; end if;
    end;
  end loop;

  return public.duel_room_json(r, 'host');
end;
$$;

revoke all on function public.create_duel_room(text) from public, anon;
grant execute on function public.create_duel_room(text) to authenticated;

-- 3) Rakip bul: 'bomba' modunu da kabul eder (geri kalanı 008 ile aynı)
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
  if p_mode is null or p_mode not in ('teams', 'teamNat', 'yakin', 'xox', 'bomba') then raise exception 'bad_mode' using errcode = '22023'; end if;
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

revoke all on function public.find_match(text, text) from public, anon;
grant execute on function public.find_match(text, text) to authenticated;
