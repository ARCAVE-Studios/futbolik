-- futbolik: oyun modları tanıtımı (kaydırmalı kartlar) her hesaba bir kez gösterilsin.
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- 001_auth_leaderboards.sql daha önce çalıştırılmış olmalı (profiles tablosu).
--
-- intro_seen_at : hesap tanıtımı bitirdi ya da geçti; doluysa tanıtım bu hesaba hiçbir cihazda bir daha gösterilmez.
--                 Var olan hesaplar boş başlar: her hesap tanıtımı bir kez görür.
-- (onboarded_at, 005: kayıt sonrası avatar/takım seçme adımı; bu sütundan ayrıdır.)

alter table public.profiles add column if not exists intro_seen_at timestamptz;

-- Kullanıcı yalnızca kendi satırını, yalnızca bu fonksiyonla işaretler (profiles'ta elle güncellenebilen tek sütun display_name).
create or replace function public.mark_intro_seen()
returns timestamptz
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  t timestamptz;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  update public.profiles set intro_seen_at = coalesce(intro_seen_at, now()) where id = uid
  returning intro_seen_at into t;
  if not found then raise exception 'profile_not_found' using errcode = 'P0002'; end if;
  return t;
end;
$$;

revoke all on function public.mark_intro_seen() from public, anon;
grant execute on function public.mark_intro_seen() to authenticated;

grant select on public.profiles to anon, authenticated;

-- PostgREST şema önbelleğini yenile (yeni sütun ve fonksiyon hemen görünsün)
notify pgrst, 'reload schema';
