-- futbolik: "Rakip bul" eşleştirmesini sağlamlaştırma (tüm online modlar).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 011_bomba_rooms.sql daha önce çalıştırılmış olmalı. Yeni tablo, kanal ya da yetki yok: yalnızca find_match ve
-- cancel_match fonksiyonları yenilenir. Fonksiyonların adı ve parametreleri aynı: eski istemciler de çalışır.
--
-- 011'deki sürüme göre farklar:
--   1) Kilit mod başına değil tek: iki oyuncu aynı anda mod değiştirince oluşan veri tabanı kilitlenmesi (deadlock) biter.
--      cancel_match de aynı kilidi kullanır.
--   2) Bekleyen oyuncu mod değiştirdiyse eski modda kurulan oda ona verilmez, kapatılır.
--   3) Eşleşme yanıtı oyuncuya ulaşmadıysa (bağlantı koptu) ortada kalan oda, oyuncu yeniden sorunca kapatılır;
--      rakibi boşuna beklemez.
--   4) Rakip olarak yalnızca son 7 saniyede sinyal vermiş oyuncu seçilir (eskiden 15: sekmesini yeni kapatmış
--      oyuncularla eşleşilebiliyordu). İstemci 2 saniyede bir sinyal verir.
--   5) 15 saniyeden eski, alınmamış eşleşme ev sahibine verilmez (rakip çoktan vazgeçmiştir).

create index if not exists duel_rooms_created_idx on public.duel_rooms (created_at);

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

  -- Eşleştirmeler sırayla yapılır (aynı anda gelen iki oyuncu birbirini kaçırmasın, kilitlenme olmasın)
  perform pg_advisory_xact_lock(hashtext('futbolik.match'));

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
    if found and r.status <> 'closed' and r.host_id = uid
       and r.mode = p_mode and me.mode = p_mode and me.ver = p_ver
       and r.created_at > now() - interval '15 seconds' then
      return jsonb_build_object('status', 'matched', 'room', public.duel_room_json(r, 'host'));
    end if;
    -- Oda kapanmış, bayatlamış ya da başka modun odası: aramaya devam (açık kaldıysa aşağıda kapanır)
    update public.duel_rooms set status = 'closed' where code = me.room_code and host_id = uid and status <> 'closed';
  end if;

  -- Hâlâ arıyorsam az önce kurulan eşleşme bana ulaşmamıştır: o oda kapanır, rakibim yeniden aramaya döner
  update public.duel_rooms set status = 'closed'
   where created_at > now() - interval '30 seconds' and status = 'playing' and uid in (host_id, guest_id);

  -- Bekleyen en eski uygun rakip
  select * into opp from public.match_queue
   where mode = p_mode and ver = p_ver and user_id <> uid and room_code is null
     and seen_at > now() - interval '7 seconds'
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

-- Aramadan vazgeç (004 ile aynı, ortak kilitle)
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
  perform pg_advisory_xact_lock(hashtext('futbolik.match'));
  delete from public.match_queue where user_id = uid returning * into me;
  if me.room_code is not null then
    update public.duel_rooms set status = 'closed' where code = me.room_code and host_id = uid;
  end if;
end;
$$;

revoke all on function public.cancel_match() from public, anon;
grant execute on function public.cancel_match() to authenticated;
