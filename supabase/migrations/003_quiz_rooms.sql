-- FutbolIQ: "Yakın Olan Kazanır" için oda kodlu online oyun.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 002_duel_rooms.sql daha önce çalıştırılmış olmalı.
--
-- Yeni tablo ya da kanal yok: düello odaları (duel_rooms, "duel:<KOD>" Realtime kanalı ve yetki kuralları) aynen
-- kullanılır. Yalnızca oda moduna 'yakin' değeri eklenir.

-- 1) Tablo: mod kısıtına 'yakin' eklenir
alter table public.duel_rooms drop constraint if exists duel_rooms_mode_check;
alter table public.duel_rooms add constraint duel_rooms_mode_check check (mode in ('teams', 'teamNat', 'yakin'));

-- 2) Oda kurma fonksiyonu: 'yakin' modunu da kabul eder (geri kalanı 002 ile aynı)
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
  if p_mode is null or p_mode not in ('teams', 'teamNat', 'yakin') then raise exception 'bad_mode' using errcode = '22023'; end if;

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
