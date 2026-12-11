/**
 * Supabase istemcisi (yalnızca web/Vercel derlemesi).
 *
 * URL ve anon anahtar herkese açık değerlerdir: tarayıcıya gömülmeleri güvenlidir. Veriyi koruyan,
 * veritabanındaki satır düzeyi güvenlik (RLS) kurallarıdır (bkz. supabase/migrations/).
 *
 * Tek dosyalık artifact derlemesinde (`npm run build:artifact`) __SUPABASE__ false olur: claude.ai
 * artifact sayfaları başka sunuculara fetch/WebSocket isteğini engeller. Orada istemci hiç
 * oluşturulmaz ve supabase-js paketi derlemeye girmez.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://mcvqjpskxwnfbbncfomv.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1jdnFqcHNreHduZmJibmNmb212Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDQ5MzksImV4cCI6MjExMjU4MDkzOX0.V5028lgwSMg9iqs9196G39go1dAEAHPZ_LCtjSIVXUI';

/** Bu derlemede Supabase kullanılabilir mi? (artifact derlemesinde false) */
export const supabaseEnabled: boolean = __SUPABASE__;

let client: Promise<SupabaseClient | null> | null = null;

/** İstemciyi ilk ihtiyaçta yükler (ayrı parça olarak); artifact derlemesinde ya da hata olursa null. */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!__SUPABASE__) return Promise.resolve(null);
  if (!client) {
    client = import('@supabase/supabase-js')
      .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'fsg.auth.v1' },
      }))
      .catch(() => null);
  }
  return client;
}
