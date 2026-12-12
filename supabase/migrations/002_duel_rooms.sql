-- FutbolIQ: oda kodlu çevrimiçi düello (iki arkadaş, rastgele eşleşme yok).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001_auth_leaderboards.sql daha önce çalıştırılmış olmalı (profiles tablosu).
--
-- Oyunun kendisi veri tabanından geçmez: hamleler ve oyun durumu Supabase Realtime'ın özel (private) kanalı
-- "duel:<KOD>" üzerinden iki oyuncu arasında yayınlanır. Bu tablo yalnızca:
--   * benzersiz oda kodu üretir,
--   * odaya kimin (ev sahibi + tek konuk) girebileceğini kaydeder,
--   * Realtime kanalına yalnızca o iki kişinin bağlanabilmesini sağlar (aşağıdaki realtime.messages kuralları).

-- ---------------------------------------------------------------------------
-- 1) Odalar
-- ---------------------------------------------------------------------------
create table if not exists public.duel_rooms (
  -- I, O, 0, 1 yok (karışmasın diye). İstemcideki ROOM_CODE_ALPHABET ile aynı.
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{5}$'),
  mode text not null check (mode in ('teams', 'teamNat')),
  host_id uuid not null references auth.users (id) on delete cascade,
  guest_id uuid references auth.users (id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'closed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '6 hours'
);

create index if not exists duel_rooms_host_idx on public.duel_rooms (host_id, created_at desc);

alter table public.duel_rooms enable row level security;

-- Odayı yalnızca üyeleri görür. Ekleme/güncelleme yalnızca aşağıdaki fonksiyonlarla yapılır.
drop policy if exists "duel_rooms: üyeler okur" on public.duel_rooms;
create policy "duel_rooms: üyeler okur" on public.duel_rooms
  for select to authenticated using (auth.uid() = host_id or auth.uid() = guest_id);

revoke all on public.duel_rooms from anon;
revoke insert, update, delete on public.duel_rooms from authenticated;
grant select on public.duel_rooms to authenticated;

-- Odanın istemciye dönen özeti (adlar profiles tablosundan; e-posta hiçbir zaman dönmez)
create or replace function public.duel_room_json(r public.duel_rooms, p_role text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'code', r.code,
    'mode', r.mode,
    'role', p_role,
    'status', r.status,
    'host_id', r.host_id,
    'host_name', (select display_name from public.profiles where id = r.host_id),
    'guest_name', (select display_name from public.profiles where id = r.guest_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- 2) Oda kur: benzersiz 5 karakterli kod döner. Kullanıcının önceki açık odaları kapanır.
-- ---------------------------------------------------------------------------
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
  if p_mode is null or p_mode not in ('teams', 'teamNat') then raise exception 'bad_mode' using errcode = '22023'; end if;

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

-- ---------------------------------------------------------------------------
-- 3) Odaya katıl (kodla). Ev sahibi ya da kayıtlı konuk tekrar girerse (sayfa yenileme) rolü döner.
-- ---------------------------------------------------------------------------
create or replace function public.join_duel_room(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.duel_rooms;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;

  select * into r from public.duel_rooms where code = upper(trim(coalesce(p_code, ''))) for update;
  if not found or r.status = 'closed' or r.expires_at < now() then
    raise exception 'room_not_found' using errcode = 'P0002';
  end if;

  if r.host_id = uid then
    return public.duel_room_json(r, 'host');
  elsif r.guest_id = uid then
    return public.duel_room_json(r, 'guest');
  elsif r.guest_id is null then
    update public.duel_rooms
       set guest_id = uid, status = 'playing', expires_at = now() + interval '6 hours'
     where code = r.code
     returning * into r;
    return public.duel_room_json(r, 'guest');
  else
    raise exception 'room_full' using errcode = '53400';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Odadan çık: oda kapanır, kanal artık açılamaz.
-- ---------------------------------------------------------------------------
create or replace function public.leave_duel_room(p_code text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  update public.duel_rooms
     set status = 'closed'
   where code = upper(trim(coalesce(p_code, '')))
     and auth.uid() in (host_id, guest_id);
end;
$$;

revoke all on function public.duel_room_json(public.duel_rooms, text) from public, anon, authenticated;
revoke all on function public.create_duel_room(text) from public, anon;
revoke all on function public.join_duel_room(text) from public, anon;
revoke all on function public.leave_duel_room(text) from public, anon;
grant execute on function public.create_duel_room(text) to authenticated;
grant execute on function public.join_duel_room(text) to authenticated;
grant execute on function public.leave_duel_room(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Realtime yetkisi: "duel:<KOD>" özel kanalını yalnızca odanın iki üyesi dinler ve ona yazar
--    (Broadcast + Presence). İstemci kanalı { private: true } ile açar.
-- ---------------------------------------------------------------------------
create or replace function public.is_duel_member(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_topic like 'duel:%' and exists (
    select 1 from public.duel_rooms r
     where r.code = substr(p_topic, 6)
       and r.status <> 'closed'
       and r.expires_at > now()
       and auth.uid() in (r.host_id, r.guest_id)
  );
$$;

revoke all on function public.is_duel_member(text) from public, anon;
grant execute on function public.is_duel_member(text) to authenticated;

drop policy if exists "duel: oda üyeleri dinler" on realtime.messages;
create policy "duel: oda üyeleri dinler" on realtime.messages
  for select to authenticated
  using (public.is_duel_member(realtime.topic()) and realtime.messages.extension in ('broadcast', 'presence'));

drop policy if exists "duel: oda üyeleri yazar" on realtime.messages;
create policy "duel: oda üyeleri yazar" on realtime.messages
  for insert to authenticated
  with check (public.is_duel_member(realtime.topic()) and realtime.messages.extension in ('broadcast', 'presence'));
