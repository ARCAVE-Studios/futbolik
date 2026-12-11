/**
 * Oturum durumu (Supabase + Google ile giriş). Yalnızca web derlemesinde etkin; artifact derlemesinde
 * `enabled` false olur ve hiçbir giriş arayüzü gösterilmez.
 *
 * Giriş yapmak isteğe bağlıdır: giriş yapmayan herkes oyunları eskisi gibi oynar, skorları bu cihazda
 * saklanır ve çevrimiçi tabloları görüntüleyebilir.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase, supabaseEnabled } from '../lib/supabase';

export interface AuthUser { id: string; name: string; avatarUrl: string | null }

export interface AuthValue {
  /** Bu derlemede giriş özelliği var mı? */
  enabled: boolean;
  /** İlk oturum kontrolü bitti mi? */
  ready: boolean;
  user: AuthUser | null;
  error: string;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

const noop = async () => {};
const OFF: AuthValue = { enabled: false, ready: true, user: null, error: '', signIn: noop, signOut: noop };
const AuthContext = createContext<AuthValue>(OFF);

export function toAuthUser(u: User | null | undefined): AuthUser | null {
  if (!u) return null;
  const m = (u.user_metadata || {}) as Record<string, unknown>;
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const name = (pick(m.full_name) || pick(m.name) || 'Oyuncu').slice(0, 40);
  const avatar = pick(m.avatar_url) || pick(m.picture);
  return { id: u.id, name, avatarUrl: /^https:\/\//.test(avatar) ? avatar : null };
}

/** Google dönüşünden sonra adres çubuğunda kalan ?code=… / #access_token=… parçalarını temizler. */
function cleanAuthParams() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; }
    if (/access_token=|error_description=/.test(url.hash)) { url.hash = ''; changed = true; }
    if (changed) window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* yoksay */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(!supabaseEnabled);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabaseEnabled) return;
    let alive = true;
    let unsub = () => {};
    (async () => {
      const sb = await getSupabase();
      if (!alive) return;
      if (!sb) { setReady(true); return; }
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        if (!alive) return;
        setUser((prev) => {
          const next = toAuthUser(session?.user);
          return prev && next && prev.id === next.id && prev.name === next.name && prev.avatarUrl === next.avatarUrl ? prev : next;
        });
      });
      unsub = () => data.subscription.unsubscribe();
      try {
        const { data: s, error: e } = await sb.auth.getSession();
        if (!alive) return;
        if (e) setError('Oturum açılamadı. Tekrar dene.');
        setUser(toAuthUser(s.session?.user));
      } catch {
        if (alive) setError('Oturum açılamadı. Tekrar dene.');
      }
      if (/[?&]error_description=|#.*error_description=/.test(window.location.href)) setError('Google ile giriş tamamlanamadı.');
      cleanAuthParams();
      if (alive) setReady(true);
    })();
    return () => { alive = false; unsub(); };
  }, []);

  const signIn = useCallback(async () => {
    setError('');
    const sb = await getSupabase();
    if (!sb) { setError('Giriş şu an kullanılamıyor.'); return; }
    const { error: e } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (e) setError('Google ile giriş başlatılamadı.');
  }, []);

  const signOut = useCallback(async () => {
    const sb = await getSupabase();
    if (!sb) return;
    await sb.auth.signOut().catch(() => {});
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(() => (supabaseEnabled ? { enabled: true, ready, user, error, signIn, signOut } : OFF), [ready, user, error, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
