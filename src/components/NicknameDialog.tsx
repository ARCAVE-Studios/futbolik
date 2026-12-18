/**
 * Google ile giriş yapan kullanıcılardan bir takma ad (nickname) ister.
 * Takma ad oyunun her yerinde (tablolar, maçlar, profil) kullanılır.
 * E-posta+şifre kayıtlarında ad zaten kayıt sırasında alınır; bu pencere onlara açılmaz.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { checkNickname, NICK_MAX, useAuth } from '../contexts/AuthContext';

export function NicknameDialog({ hidden = false }: { hidden?: boolean }) {
  const auth = useAuth();
  if (!auth.enabled || !auth.user?.needsNickname || hidden) return null;
  return <NicknameDialogBody />;
}

function NicknameDialogBody() {
  const { saveNickname } = useAuth();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => { ref.current?.focus(); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { error: bad } = checkNickname(value);
    if (bad) { setErr(bad); return; }
    setBusy(true); setErr('');
    const r = await saveNickname(value);
    setBusy(false);
    if (!r.ok) setErr(r.message);
    // ok ise AuthContext needsNickname false olur → pencere kapanır
  };

  return (
    <div className="modal-back">
      <div className="modal small auth-modal nick-modal" role="dialog" aria-modal="true" aria-label="Takma ad seç" onClick={(e) => e.stopPropagation()}>
        <div className="auth-head">
          <h3>Takma adını seç</h3>
        </div>
        <p className="muted small">Oyun içinde, liderlik tablolarında ve çevrimiçi maçlarda bu ad görünür. Gerçek adın yerine bir takma ad kullan.</p>
        <form onSubmit={submit}>
          <div className="auth-field">
            <label htmlFor="nick-input">Takma ad</label>
            <input id="nick-input" ref={ref} type="text" autoComplete="nickname" maxLength={NICK_MAX}
              value={value} onChange={(e) => setValue(e.target.value)}
              placeholder="ör. FutbolKral42" disabled={busy} data-testid="nick-input" />
          </div>
          {err && <p className="auth-err" role="alert">{err}</p>}
          <button type="submit" className="btn primary auth-submit" disabled={busy} data-testid="nick-submit">
            {busy ? 'Kaydediliyor…' : 'Devam'}
          </button>
        </form>
      </div>
    </div>
  );
}
