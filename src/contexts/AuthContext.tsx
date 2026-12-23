/**
 * Oturum durumu (Supabase: e-posta + şifre ya da Google ile giriş). Yalnızca web derlemesinde etkin; artifact derlemesinde
 * `enabled` false olur ve hiçbir giriş arayüzü gösterilmez.
 *
 * Giriş yapmak isteğe bağlıdır: giriş yapmayan herkes oyunları eskisi gibi oynar, skorları bu cihazda
 * saklanır ve çevrimiçi tabloları görüntüleyebilir.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase, supabaseEnabled } from '../lib/supabase';
import { cleanAvatarId, cleanTeamId } from '../data/profileOptions';
import type { AccountIntro } from '../lib/onboarding';
import { KVKK_VERSION, TERMS_VERSION } from '../lib/legal';

export interface AuthUser {
  id: string;
  /** Oyunda her yerde görünen ad: takma ad (nickname) varsa o, yoksa hesap adı */
  name: string;
  avatarUrl: string | null;
  /** Hesabın açıldığı an (ISO) */
  createdAt?: string;
  /** Google ile giriş yapmış ama henüz takma ad seçmemiş: takma ad penceresi açılır */
  needsNickname?: boolean;
}

export const NICK_MIN = 3;
export const NICK_MAX = 18;
/** Takma adı temizler (boşlukları sadeleştirir); geçersizse hata metni döner. */
export function checkNickname(raw: string): { nick: string; error: string } {
  const nick = raw.trim().replace(/\s+/g, ' ');
  if (nick.length < NICK_MIN) return { nick, error: `Takma ad en az ${NICK_MIN} karakter olmalı.` };
  if (nick.length > NICK_MAX) return { nick, error: `Takma ad en fazla ${NICK_MAX} karakter olabilir.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(nick)) return { nick, error: 'Yalnızca harf, rakam, boşluk, nokta, tire ve alt çizgi kullan.' };
  return { nick, error: '' };
}

/** Giriş penceresinin görünümü: giriş, kayıt, şifre sıfırlama isteği, bağlantıdan gelince yeni şifre. */
export type AuthView = 'signin' | 'signup' | 'forgot' | 'recovery';

/**
 * Profil seçimleri (supabase/migrations/005_profile_choices.sql): hazır avatar + tutulan takım.
 * `onboarded` false ise kayıt sonrası karşılama penceresi açılır.
 */
export interface ProfileChoices { avatar: string | null; team: string | null; onboarded: boolean }
/** Profil yüklenemediyse nedeni: setup = sunucuda sütunlar yok, missing = profil satırı yok, network = ulaşılamadı */
export type ProfileError = '' | 'setup' | 'missing' | 'network';

/** E-posta işlemlerinin sonucu: hata metni ya da (başarıda) bilgi metni. */
export interface AuthResult { ok: boolean; message: string }

/** Şifre sıfırlama bağlantısının dönüş adresine eklenen işaret (yedek: PASSWORD_RECOVERY olayı kaçarsa). */
const RECOVERY_PARAM = 'sifre';
export const MIN_PASSWORD = 6;

export interface AuthValue {
  /** Bu derlemede giriş özelliği var mı? */
  enabled: boolean;
  /** İlk oturum kontrolü bitti mi? */
  ready: boolean;
  user: AuthUser | null;
  error: string;
  /** Giriş penceresini açar (varsayılan: giriş görünümü). */
  signIn(view?: AuthView): Promise<void>;
  signOut(): Promise<void>;
  /** Hesabı ve tüm verilerini kalıcı olarak siler (013 SQL), sonra oturumu kapatıp giriş penceresini açar. */
  deleteAccount(): Promise<AuthResult>;
  /** Açık giriş penceresi görünümü; null = kapalı */
  dialog: AuthView | null;
  openDialog(view: AuthView): void;
  closeDialog(): void;
  signInWithGoogle(): Promise<void>;
  signInWithEmail(email: string, password: string): Promise<AuthResult>;
  signUpWithEmail(email: string, password: string, name: string): Promise<AuthResult>;
  sendPasswordReset(email: string): Promise<AuthResult>;
  updatePassword(password: string): Promise<AuthResult>;
  /** Giriş yapan kullanıcının profil seçimleri; null = henüz yüklenmedi ya da sunucuda bu özellik yok. */
  profile: ProfileChoices | null;
  /** Avatar / takım penceresi açık mı ('welcome' = kayıt sonrası ilk kez, 'edit' = menüden) */
  profileDialog: null | 'welcome' | 'edit';
  profileError: ProfileError;
  openProfile(): void;
  closeProfile(): void;
  saveProfile(avatar: string | null, team: string | null): Promise<AuthResult>;
  /** Oyun modları tanıtımını bu hesap gördü mü (009 SQL)? null = henüz yüklenmedi */
  introSeen: AccountIntro | null;
  /** Tanıtımı bu hesap için "gördü" diye sunucuya yazar. */
  markIntroSeen(): Promise<void>;
  /** Takma adı kaydeder: profil adı (tablolar, maçlar) + hesap bilgisi (oyun içi). */
  saveNickname(nick: string): Promise<AuthResult>;
}

const noop = async () => {};
const offResult = async (): Promise<AuthResult> => ({ ok: false, message: 'Giriş şu an kullanılamıyor.' });
const OFF: AuthValue = {
  enabled: false, ready: true, user: null, error: '', signIn: noop, signOut: noop, deleteAccount: offResult,
  dialog: null, openDialog: () => {}, closeDialog: () => {}, signInWithGoogle: noop,
  signInWithEmail: offResult, signUpWithEmail: offResult, sendPasswordReset: offResult, updatePassword: offResult,
  profile: null, profileDialog: null, profileError: '', openProfile: () => {}, closeProfile: () => {}, saveProfile: offResult,
  introSeen: null, markIntroSeen: noop, saveNickname: offResult,
};

/** Sunucudaki profil satırını doğrular (bilinmeyen avatar/takım kimlikleri yok sayılır). */
export function parseProfileChoices(v: unknown): ProfileChoices | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return { avatar: cleanAvatarId(r.avatar_id), team: cleanTeamId(r.favorite_team), onboarded: typeof r.onboarded_at === 'string' && r.onboarded_at.length > 0 };
}
const AuthContext = createContext<AuthValue>(OFF);

export function toAuthUser(u: User | null | undefined): AuthUser | null {
  if (!u) return null;
  const m = (u.user_metadata || {}) as Record<string, unknown>;
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const nickname = pick(m.nickname);
  const name = (nickname || pick(m.full_name) || pick(m.name) || 'Oyuncu').slice(0, 40);
  const avatar = pick(m.avatar_url) || pick(m.picture);
  // Google hesabıyla açılan hesaplar (ilk sağlayıcı google) takma ad seçene kadar gerçek adla görünmesin
  const app = (u.app_metadata || {}) as Record<string, unknown>;
  const needsNickname = !nickname && app.provider === 'google';
  return { id: u.id, name, avatarUrl: /^https:\/\//.test(avatar) ? avatar : null, createdAt: typeof u.created_at === 'string' ? u.created_at : undefined, needsNickname };
}

const returnUrl = () => window.location.origin + window.location.pathname;

/** Supabase hata kodlarını Türkçe, kullanıcıya gösterilecek metne çevirir. */
export function authErrorText(e: { code?: string; message?: string; status?: number } | null | undefined): string {
  const code = e?.code || '';
  const msg = (e?.message || '').toLowerCase();
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'E-posta ya da şifre hatalı.';
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) return 'E-posta adresini henüz doğrulamadın. Gelen kutundaki bağlantıya tıkla (spam klasörüne de bak).';
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) return 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene ya da şifreni sıfırla.';
  if (code === 'weak_password' || msg.includes('password should')) return `Şifre çok zayıf. En az ${MIN_PASSWORD} karakter kullan; harf ve rakam karıştır.`;
  if (code === 'same_password') return 'Yeni şifre eskisinden farklı olmalı.';
  if (code === 'email_address_invalid' || msg.includes('invalid format') || (msg.includes('email address') && msg.includes('invalid'))) return 'Geçerli bir e-posta adresi gir.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || e?.status === 429) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
  if (code === 'signup_disabled' || code === 'email_provider_disabled') return 'E-posta ile kayıt şu an kapalı.';
  if (msg.includes('sending') && msg.includes('email')) return 'Doğrulama e-postası gönderilemedi (e-posta sunucusu hatası). Biraz sonra tekrar dene.';
  if (code === 'session_not_found' || code === 'session_expired' || msg.includes('auth session missing')) return 'Bağlantının süresi dolmuş. Şifre sıfırlama bağlantısını yeniden iste.';
  // Tanınmayan hata: sorunun kaynağı anlaşılsın diye sunucunun döndürdüğü metni de göster
  const detail = [e?.status, code, e?.message].filter(Boolean).join(' · ');
  return detail ? `Bir sorun oluştu (${detail.slice(0, 160)}).` : 'Bir sorun oluştu. Bağlantını kontrol edip tekrar dene.';
}

/** Google dönüşünden sonra adres çubuğunda kalan ?code=… / #access_token=… parçalarını temizler. */
function cleanAuthParams() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const k of ['code', 'error', 'error_code', 'error_description', 'state', 'sb_flow_id', RECOVERY_PARAM]) if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; }
    if (/access_token=|error_description=/.test(url.hash)) { url.hash = ''; changed = true; }
    if (changed) window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* yoksay */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(!supabaseEnabled);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<AuthView | null>(null);
  const [profile, setProfile] = useState<ProfileChoices | null>(null);
  const [profileDialog, setProfileDialog] = useState<null | 'welcome' | 'edit'>(null);
  const [profileError, setProfileError] = useState<ProfileError>('');
  const [introSeen, setIntroSeen] = useState<AccountIntro | null>(null);
  const uid = user?.id ?? null;

  // Oyun modları tanıtımı bu hesaba gösterildi mi? Ayrı sorgu: sütun yoksa (009 çalıştırılmadıysa) profil yüklemesi bozulmasın.
  useEffect(() => {
    setIntroSeen(null);
    if (!uid) return;
    let alive = true;
    (async () => {
      const sb = await getSupabase();
      if (!sb || !alive) { if (alive) setIntroSeen('off'); return; }
      for (let i = 0; i < 3 && alive; i++) {
        if (i) await new Promise((r) => setTimeout(r, i * 1500));
        try {
          const { data, error: e } = await sb.from('profiles').select('intro_seen_at').eq('id', uid).maybeSingle();
          if (!alive) return;
          if (e) {
            console.warn('[tanıtım] hesap kaydı okunamadı', e.code, e.message);
            if (/42703|PGRST204|PGRST200/.test(String(e.code))) break;
            continue;
          }
          const v = (data as { intro_seen_at?: unknown } | null)?.intro_seen_at;
          setIntroSeen(typeof v === 'string' && v ? 'yes' : 'no');
          return;
        } catch { /* tekrar dene */ }
      }
      if (alive) setIntroSeen('off');
    })();
    return () => { alive = false; };
  }, [uid]);

  const markIntroSeen = useCallback(async () => {
    setIntroSeen((v) => (v === 'no' ? 'yes' : v));
    const sb = await getSupabase();
    if (!sb) return;
    try {
      const { error: e } = await sb.rpc('mark_intro_seen');
      if (e) console.warn('[tanıtım] hesap kaydı yazılamadı', e.code, e.message);
    } catch (err) { console.warn('[tanıtım] hesap kaydı yazılamadı', err); }
  }, []);

  // Giriş yapınca profil seçimlerini yükle; karşılama adımı tamamlanmadıysa pencereyi aç.
  // Sütunlar sunucuda yoksa (005 çalıştırılmadıysa) sorgu hata verir ve özellik sessizce kapalı kalır.
  useEffect(() => {
    setProfile(null);
    setProfileDialog(null);
    setProfileError('');
    if (!uid) return;
    let alive = true;
    (async () => {
      const sb = await getSupabase();
      if (!sb || !alive) return;
      try {
        // Oturum yeni açıldıysa ilk istek token yenilenirken düşebilir: birkaç kez dene
        for (let i = 0; i < 3 && alive; i++) {
          if (i) await new Promise((r) => setTimeout(r, i * 1500));
          const { data, error: e } = await sb.from('profiles').select('avatar_id, favorite_team, onboarded_at').eq('id', uid).maybeSingle();
          if (!alive) return;
          if (e) {
            console.warn('[profil] yüklenemedi', e.code, e.message);
            // Sütun yok (005 çalıştırılmamış ya da şema önbelleği eski): tekrar denemenin anlamı yok
            if (/42703|PGRST204|PGRST200/.test(String(e.code))) { setProfileError('setup'); return; }
            continue;
          }
          if (!data) { console.warn('[profil] profil satırı bulunamadı'); setProfileError('missing'); }
          const p = parseProfileChoices(data) ?? { avatar: null, team: null, onboarded: false };
          setProfile(p);
          setProfileError('');
          if (!p.onboarded) setProfileDialog('welcome');
          return;
        }
        if (alive) setProfileError('network');
      } catch (err) { console.warn('[profil] yüklenemedi', err); if (alive) setProfileError('network'); }
    })();
    return () => { alive = false; };
  }, [uid]);

  useEffect(() => {
    if (!supabaseEnabled) return;
    let alive = true;
    let unsub = () => {};
    (async () => {
      const sb = await getSupabase();
      if (!alive) return;
      if (!sb) { setReady(true); return; }
      const recoveryLink = new URL(window.location.href).searchParams.has(RECOVERY_PARAM);
      const { data } = sb.auth.onAuthStateChange((event, session) => {
        if (!alive) return;
        // Şifre sıfırlama bağlantısıyla gelindi: geçici oturum açık, yeni şifre iste
        if (event === 'PASSWORD_RECOVERY') setDialog('recovery');
        // Giriş tamamlandıysa giriş/kayıt penceresini kapat (yeni şifre penceresi kalsın)
        if (event === 'SIGNED_IN') setDialog((d) => (d === 'recovery' ? d : null));
        setUser((prev) => {
          const next = toAuthUser(session?.user);
          return prev && next && prev.id === next.id && prev.name === next.name && prev.avatarUrl === next.avatarUrl && prev.createdAt === next.createdAt && prev.needsNickname === next.needsNickname ? prev : next;
        });
      });
      unsub = () => data.subscription.unsubscribe();
      try {
        const { data: s, error: e } = await sb.auth.getSession();
        if (!alive) return;
        if (e) setError('Oturum açılamadı. Tekrar dene.');
        setUser(toAuthUser(s.session?.user));
        if (recoveryLink && s.session) setDialog('recovery');
      } catch {
        if (alive) setError('Oturum açılamadı. Tekrar dene.');
      }
      if (/[?&]error_description=|#.*error_description=/.test(window.location.href)) {
        setError(recoveryLink ? 'Şifre sıfırlama bağlantısı geçersiz ya da süresi dolmuş. Yeniden iste.' : 'Giriş tamamlanamadı. Tekrar dene.');
        if (recoveryLink) setDialog('forgot');
      }
      cleanAuthParams();
      if (alive) setReady(true);
    })();
    return () => { alive = false; unsub(); };
  }, []);

  const openDialog = useCallback((view: AuthView) => { setError(''); setDialog(view); }, []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const signIn = useCallback(async (view: AuthView = 'signin') => { openDialog(view); }, [openDialog]);

  const signInWithGoogle = useCallback(async () => {
    setError('');
    const sb = await getSupabase();
    if (!sb) { setError('Giriş şu an kullanılamıyor.'); return; }
    const { error: e } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnUrl() } });
    if (e) setError('Google ile giriş başlatılamadı.');
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return offResult();
    try {
      const { data, error: e } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (e) { console.warn('[auth]', e.status, e.code, e.message); return { ok: false, message: authErrorText(e) }; }
      setUser(toAuthUser(data.user));
      setDialog(null);
      return { ok: true, message: '' };
    } catch (x) { console.warn('[auth]', x); return { ok: false, message: authErrorText(null) }; }
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string, name: string): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return offResult();
    const display = name.trim().replace(/\s+/g, ' ').slice(0, 40);
    try {
      const { data, error: e } = await sb.auth.signUp({
        email: email.trim(),
        password,
        // handle_new_user tetikleyicisi profil adını full_name / name alanından alır
        options: { data: { full_name: display, name: display, nickname: display, kvkk_ack: KVKK_VERSION, terms_ack: TERMS_VERSION }, emailRedirectTo: returnUrl() },
      });
      if (e) { console.warn('[auth]', e.status, e.code, e.message); return { ok: false, message: authErrorText(e) }; }
      // E-posta doğrulaması açıkken var olan bir adresle kayıt, kimliksiz sahte kullanıcı döndürür
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return { ok: false, message: authErrorText({ code: 'user_already_exists' }) };
      }
      if (data.session) {
        setUser(toAuthUser(data.user));
        setDialog(null);
        return { ok: true, message: '' };
      }
      return { ok: true, message: `Doğrulama bağlantısını ${email.trim()} adresine gönderdik. Bağlantıya tıklayınca hesabın açılır ve giriş yapmış olursun.` };
    } catch (x) { console.warn('[auth]', x); return { ok: false, message: authErrorText(null) }; }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return offResult();
    try {
      const { error: e } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${returnUrl()}?${RECOVERY_PARAM}=yeni` });
      if (e) { console.warn('[auth]', e.status, e.code, e.message); return { ok: false, message: authErrorText(e) }; }
      return { ok: true, message: `Bu adrese kayıtlı bir hesap varsa, şifre sıfırlama bağlantısını ${email.trim()} adresine gönderdik. Bağlantıyı bu cihazda ve bu tarayıcıda aç.` };
    } catch (x) { console.warn('[auth]', x); return { ok: false, message: authErrorText(null) }; }
  }, []);

  const updatePassword = useCallback(async (password: string): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return offResult();
    try {
      const { data, error: e } = await sb.auth.updateUser({ password });
      if (e) { console.warn('[auth]', e.status, e.code, e.message); return { ok: false, message: authErrorText(e) }; }
      setUser(toAuthUser(data.user));
      return { ok: true, message: 'Şifren güncellendi. Artık yeni şifrenle giriş yapabilirsin.' };
    } catch (x) { console.warn('[auth]', x); return { ok: false, message: authErrorText(null) }; }
  }, []);

  const openProfile = useCallback(() => setProfileDialog('edit'), []);
  const closeProfile = useCallback(() => setProfileDialog(null), []);

  const saveProfile = useCallback(async (avatar: string | null, team: string | null): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return offResult();
    try {
      const { data, error: e } = await sb.rpc('set_profile_choices', { p_avatar: cleanAvatarId(avatar) ?? '', p_team: cleanTeamId(team) ?? '' });
      if (e) {
        console.warn('[profil] kaydedilemedi', e.code, e.message);
        const m = `${e.code} ${e.message}`;
        return { ok: false, message: /PGRST202|Could not find the function|42883|42703/.test(m) ? 'Profil seçimleri sunucuda henüz kurulmamış (005 SQL).'
          : /profile_not_found|P0002/.test(m) ? 'Profilin sunucuda bulunamadı. Çıkış yapıp yeniden giriş yap.'
          : `Kaydedilemedi (${e.code || 'hata'}). Bağlantını kontrol edip tekrar dene.` };
      }
      setProfile(parseProfileChoices(data) ?? { avatar, team, onboarded: true });
      setProfileDialog(null);
      return { ok: true, message: '' };
    } catch { return { ok: false, message: 'Kaydedilemedi. Bağlantını kontrol edip tekrar dene.' }; }
  }, []);

  const saveNickname = useCallback(async (raw: string): Promise<AuthResult> => {
    const { nick, error: bad } = checkNickname(raw);
    if (bad) return { ok: false, message: bad };
    const sb = await getSupabase();
    if (!sb || !uid) return offResult();
    try {
      // Liderlik tabloları ve çevrimiçi maçlar adı profiles.display_name'den okur
      const { error: pe } = await sb.from('profiles').update({ display_name: nick }).eq('id', uid);
      if (pe) { console.warn('[takma ad] profil yazılamadı', pe.code, pe.message); return { ok: false, message: 'Kaydedilemedi. Bağlantını kontrol edip tekrar dene.' }; }
      // Oyun içi ad hesap bilgisinden gelir; Google her girişte full_name'i yeniler ama nickname alanına dokunmaz
      const { data, error: ue } = await sb.auth.updateUser({ data: { nickname: nick } });
      if (ue) { console.warn('[takma ad] hesap bilgisi yazılamadı', ue.code, ue.message); return { ok: false, message: authErrorText(ue) }; }
      setUser(toAuthUser(data.user));
      return { ok: true, message: '' };
    } catch { return { ok: false, message: 'Kaydedilemedi. Bağlantını kontrol edip tekrar dene.' }; }
  }, [uid]);

  const signOut = useCallback(async () => {
    const sb = await getSupabase();
    if (!sb) return;
    // Yalnızca bu cihazdaki oturum kapanır; diğer cihazlardaki girişler sürer
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    setUser(null);
  }, []);

  const deleteAccount = useCallback(async (): Promise<AuthResult> => {
    const sb = await getSupabase();
    if (!sb) return { ok: false, message: 'Giriş şu an kullanılamıyor.' };
    try {
      const { error: e } = await sb.rpc('delete_my_account');
      if (e) {
        console.warn('[hesap silme]', e.code, e.message);
        return { ok: false, message: e.code === 'PGRST202' ? 'Hesap silme sunucuda henüz kurulmamış.' : 'Hesap silinemedi. Bağlantını kontrol edip tekrar dene.' };
      }
    } catch { return { ok: false, message: 'Hesap silinemedi. Bağlantını kontrol edip tekrar dene.' }; }
    // Hesap sunucuda silindi: bu cihazdaki oturumu kapat ve giriş penceresini aç
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    setUser(null);
    setDialog('signin');
    return { ok: true, message: '' };
  }, []);

  const value = useMemo<AuthValue>(() => (supabaseEnabled
    ? { enabled: true, ready, user, error, signIn, signOut, deleteAccount, dialog, openDialog, closeDialog, signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, updatePassword, profile, profileDialog, profileError, openProfile, closeProfile, saveProfile, introSeen, markIntroSeen, saveNickname }
    : OFF), [ready, user, error, signIn, signOut, deleteAccount, dialog, openDialog, closeDialog, signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, updatePassword, profile, profileDialog, profileError, openProfile, closeProfile, saveProfile, introSeen, markIntroSeen, saveNickname]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
