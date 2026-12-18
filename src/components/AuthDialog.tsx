/**
 * Giriş penceresi: e-posta + şifre ile giriş / kayıt, "Şifremi unuttum" ve (sıfırlama bağlantısından
 * dönünce) yeni şifre belirleme. Google ile giriş de aynı pencerede seçenek olarak durur.
 *
 * Oturum Supabase tarafından bu tarayıcıda saklanır ve kendiliğinden yenilenir: kullanıcı "Çıkış yap"
 * demedikçe uygulamayı her açışında yeniden şifre girmez.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MIN_PASSWORD, useAuth, type AuthView } from '../contexts/AuthContext';
import { LegalModal, type LegalDoc } from './Legal';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Görünümler arasında geçerken (giriş ↔ kayıt ↔ şifremi unuttum) yazılan e-posta kaybolmasın */
let lastEmail = '';

const TITLE: Record<AuthView, string> = {
  signin: 'Giriş yap',
  signup: 'Hesap oluştur',
  forgot: 'Şifremi unuttum',
  recovery: 'Yeni şifre belirle',
};

export function AuthDialog() {
  const auth = useAuth();
  const view = auth.dialog;
  if (!auth.enabled || !view) return null;
  // Görünüm değişince form durumu sıfırlansın
  return <AuthDialogBody key={view} view={view} />;
}

function AuthDialogBody({ view }: { view: AuthView }) {
  const { openDialog, closeDialog, signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, updatePassword, error: authError, user } = useAuth();
  const [email, setEmail] = useState(lastEmail);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(authError);
  const [info, setInfo] = useState('');
  const [done, setDone] = useState(false);
  const [kvkk, setKvkk] = useState(false);
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy && !legal) closeDialog(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, closeDialog, legal]);
  useEffect(() => { lastEmail = email; }, [email]);

  const go = (v: AuthView) => { if (!busy) openDialog(v); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr(''); setInfo('');
    if (view !== 'recovery' && !EMAIL_RE.test(email.trim())) { setErr('Geçerli bir e-posta adresi gir.'); return; }
    if (view === 'signup' && name.trim().length < 2) { setErr('Liderlik tablolarında görünecek bir ad gir (en az 2 harf).'); return; }
    if (view === 'signup' || view === 'recovery') {
      if (password.length < MIN_PASSWORD) { setErr(`Şifre en az ${MIN_PASSWORD} karakter olmalı.`); return; }
      if (password !== password2) { setErr('Şifreler birbiriyle aynı değil.'); return; }
    }
    if (view === 'signup' && !kvkk) { setErr(KVKK_ERR); return; }
    if (view === 'signin' && !password) { setErr('Şifreni gir.'); return; }
    setBusy(true);
    const r = view === 'signin' ? await signInWithEmail(email, password)
      : view === 'signup' ? await signUpWithEmail(email, password, name)
      : view === 'forgot' ? await sendPasswordReset(email)
      : await updatePassword(password);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    if (r.message) { setInfo(r.message); setDone(true); setPassword(''); setPassword2(''); }
  };

  const pwType = showPw ? 'text' : 'password';
  const showForm = !done;

  return (
    <div className="modal-back" onClick={() => { if (!busy) closeDialog(); }}>
      <div className="modal small auth-modal" role="dialog" aria-modal="true" aria-label={TITLE[view]} onClick={(e) => e.stopPropagation()} data-testid="auth-dialog">
        <div className="auth-head">
          <h3>{TITLE[view]}</h3>
          <button type="button" className="auth-x" aria-label="Kapat" onClick={closeDialog} disabled={busy}>×</button>
        </div>

        {(view === 'signin' || view === 'signup') && (
          <div className="auth-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={view === 'signin'} className={view === 'signin' ? 'on' : ''} onClick={() => go('signin')} data-testid="auth-tab-signin">Giriş yap</button>
            <button type="button" role="tab" aria-selected={view === 'signup'} className={view === 'signup' ? 'on' : ''} onClick={() => go('signup')} data-testid="auth-tab-signup">Kayıt ol</button>
          </div>
        )}

        {view === 'forgot' && !done && <p className="muted small">Hesabının e-posta adresini yaz; şifreni yenilemen için bir bağlantı gönderelim.</p>}
        {view === 'recovery' && !done && <p className="muted small">{user?.name ? <><b>{user.name}</b> hesabı için </> : null}yeni şifreni iki kez yaz.</p>}

        {info && <p className="auth-ok" role="status" data-testid="auth-info">{info}</p>}

        {showForm && (
          <form onSubmit={submit} noValidate>
            {view !== 'recovery' && (
              <div className="field">
                <label htmlFor="auth-email">E-posta</label>
                <input ref={first} id="auth-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
                  value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ornek@mail.com" />
              </div>
            )}
            {view === 'signup' && (
              <div className="field">
                <label htmlFor="auth-name">Görünen ad</label>
                <input id="auth-name" type="text" autoComplete="nickname" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Liderlik tablolarında bu ad görünür" />
              </div>
            )}
            {view !== 'forgot' && (
              <div className="field">
                <label htmlFor="auth-pw">{view === 'recovery' ? 'Yeni şifre' : 'Şifre'}</label>
                <div className="auth-pw">
                  <input ref={view === 'recovery' ? first : undefined} id="auth-pw" type={pwType} autoComplete={view === 'signin' ? 'current-password' : 'new-password'}
                    value={password} onChange={(e) => setPassword(e.target.value)} placeholder={view === 'signin' ? '' : `En az ${MIN_PASSWORD} karakter`} />
                  <button type="button" className="auth-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}>{showPw ? 'Gizle' : 'Göster'}</button>
                </div>
              </div>
            )}
            {(view === 'signup' || view === 'recovery') && (
              <div className="field">
                <label htmlFor="auth-pw2">{view === 'recovery' ? 'Yeni şifre (tekrar)' : 'Şifre (tekrar)'}</label>
                <input id="auth-pw2" type={pwType} autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
              </div>
            )}

            {view === 'signup' && <KvkkCheck checked={kvkk} onChange={setKvkk} onOpen={setLegal} />}

            {err && <p className="err" role="alert" data-testid="auth-error">{err}</p>}

            <button type="submit" className="btn primary auth-submit" disabled={busy} data-testid="auth-submit">
              {busy ? 'Bekle…' : view === 'signin' ? 'Giriş yap' : view === 'signup' ? 'Kayıt ol' : view === 'forgot' ? 'Sıfırlama bağlantısı gönder' : 'Şifreyi kaydet'}
            </button>

            {view === 'signin' && <button type="button" className="auth-link" onClick={() => go('forgot')} data-testid="auth-forgot">Şifremi unuttum</button>}
          </form>
        )}

        {view === 'forgot' && <button type="button" className="auth-link" onClick={() => go('signin')}>← Girişe dön</button>}
        {view === 'signup' && done && <button type="button" className="auth-link" onClick={() => go('signin')}>Doğruladıysan giriş yap</button>}
        {view === 'recovery' && done && <button type="button" className="btn primary auth-submit" onClick={closeDialog}>Tamam</button>}

        {(view === 'signin' || view === 'signup') && (
          <>
            <div className="auth-or"><span>ya da</span></div>
            <button type="button" className="btn ghost auth-google" disabled={busy} onClick={() => {
              if (view === 'signup' && !kvkk) { setErr(KVKK_ERR); return; }
              setBusy(true); void signInWithGoogle().finally(() => setBusy(false));
            }} data-testid="auth-google">
              <GoogleMark /> Google ile devam et
            </button>
            {view === 'signin' && (
              <p className="muted small auth-note">Google ile ilk kez giriş yapıyorsan hesabın oluşturulur; devam ederek <button type="button" className="legal-link" onClick={() => setLegal('kosullar')}>Kullanım Koşulları</button>’nı kabul etmiş ve <button type="button" className="legal-link" onClick={() => setLegal('kvkk')}>KVKK Aydınlatma Metni</button>’ni okumuş olursun.</p>
            )}
            <p className="muted small auth-note">Bir kez giriş yapman yeterli: bu cihazda “Çıkış yap” diyene kadar oturumun açık kalır.</p>
          </>
        )}
      </div>
      {legal && <LegalModal doc={legal} onClose={() => setLegal(null)} />}
    </div>
  );
}

const KVKK_ERR = 'Devam etmek için Kullanım Koşulları’nı kabul et ve KVKK Aydınlatma Metni’ni okuduğunu onayla.';

function KvkkCheck({ checked, onChange, onOpen }: { checked: boolean; onChange: (v: boolean) => void; onOpen: (doc: LegalDoc) => void }) {
  return (
    <label className="legal-check" data-testid="auth-kvkk">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid="auth-kvkk-box" />
      <span>
        <button type="button" className="legal-link" onClick={(e) => { e.preventDefault(); onOpen('kosullar'); }} data-testid="auth-terms-open">Kullanım Koşulları</button>’nı kabul ediyorum,{' '}
        <button type="button" className="legal-link" onClick={(e) => { e.preventDefault(); onOpen('kvkk'); }} data-testid="auth-kvkk-open">KVKK Aydınlatma Metni</button>’ni okudum ve anladım.
      </span>
    </label>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
