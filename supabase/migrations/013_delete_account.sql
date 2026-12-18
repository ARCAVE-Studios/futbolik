-- futbolik: uygulama içinden hesap silme (Apple App Store ve Google Play zorunluluğu).
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001–012 daha önce çalıştırılmış olmalı. Ardından 012_rls_audit.sql'i yeniden çalıştırmak zararsızdır.
--
-- delete_my_account(): giriş yapan kullanıcı YALNIZCA kendi hesabını siler. Parametre almaz; silinecek kimlik
-- her zaman auth.uid()'dir, başkasının kimliği verilemez. Ziyaretçi (anon) çağıramaz.
-- Sırasıyla kullanıcının skorlarını, X-O-X maçlarını, eşleşme kuyruğunu, açtığı odaları, satın aldığı öğeleri,
-- ödül kayıtlarını ve profil satırını siler; en son auth.users satırını (giriş hesabı) siler.
-- (Tabloların çoğu zaten "on delete cascade" ile bağlı; açıkça silmek hiçbir satırın arkada kalmamasını sağlar.)

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Giriş yapılmamış' using errcode = '28000';
  end if;

  delete from public.hl_leaderboard      where user_id = uid;
  delete from public.mystery_leaderboard where user_id = uid;
  delete from public.xox_matches         where host_id = uid or guest_id = uid;
  delete from public.match_queue         where user_id = uid;
  delete from public.duel_rooms          where host_id = uid;
  update public.duel_rooms set guest_id = null where guest_id = uid;
  delete from public.user_items          where user_id = uid;
  delete from public.economy_awards      where user_id = uid;
  delete from public.profiles            where id = uid;
  delete from auth.users                 where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- PostgREST şema önbelleğini yenile (yeni fonksiyon hemen çağrılabilsin)
notify pgrst, 'reload schema';
