import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { favoriteTeamName } from '../data/profileOptions';
import { Avatar, initials } from './Avatar';
import { useEconomy } from '../contexts/EconomyContext';
import { Badge, Framed, FxName } from './Cosmetics';

const MENU_W = 240;

/** Üst çubuktaki hesap düğmesi: girişte kullanıcının resmi + adı ve çıkış menüsü, değilse “Giriş yap”. */
export function AccountButton() {
  const { enabled, ready, user, signIn, signOut, error, profile, profileError, openProfile } = useAuth();
  const { look } = useEconomy();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { setImgOk(true); }, [user?.avatarUrl]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!enabled || !ready) return null;

  if (!user) {
    return (
      <button type="button" className="btn ghost sm acct-in" disabled={busy} title={error || 'E-posta ya da Google ile giriş yap; skorların çevrimiçi tablolara yazılsın.'}
        onClick={async () => { setBusy(true); await signIn(); setBusy(false); }} data-testid="sign-in">
        Giriş yap
      </button>
    );
  }

  const first = user.name.split(/\s+/)[0] || user.name;
  return (
    <div className="acct" ref={box}>
      <button type="button" className="btn ghost sm acct-btn" aria-haspopup="menu" aria-expanded={open} data-testid="account"
        onClick={(e) => {
          // Menü sabit konumlu: mobilde yatay kayan üst menünün içinde kırpılmasın.
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)) });
          setOpen(!open);
        }}>
        {profile?.avatar
          ? <Framed frame={look.frame} className="acct-fr"><Avatar id={profile.avatar} name={user.name} size={24} className="acct-av" /></Framed>
          : user.avatarUrl && imgOk
          ? <img className="acct-av" src={user.avatarUrl} alt="" width={24} height={24} referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
          : <span className="acct-av acct-ini" aria-hidden="true">{initials(user.name)}</span>}
        <span className="acct-name"><FxName fx={look.fx}>{first}</FxName></span>
      </button>
      {open && (
        <div className="acct-menu" role="menu" style={pos ? { top: pos.top, left: pos.left, width: MENU_W } : undefined}>
          <p className="acct-full"><FxName fx={look.fx}>{user.name}</FxName><Badge id={look.badge} size={15} /></p>
          {profile && (
            <div className="acct-prof">
              <Framed frame={look.frame}><Avatar id={profile.avatar} name={user.name} size={36} /></Framed>
              <span className="small">{favoriteTeamName(profile.team) ? <>Tuttuğun takım: <b>{favoriteTeamName(profile.team)}</b></> : <span className="muted">Takım seçilmedi</span>}</span>
            </div>
          )}
          <p className="muted small">Skorların çevrimiçi liderlik tablolarına bu adla yazılır.</p>
          {profileError === 'setup' && <p className="err small">Avatar ve takım seçimi sunucuda henüz kurulmamış.</p>}
          <button type="button" role="menuitem" className="btn ghost sm" onClick={() => { setOpen(false); openProfile(); }} data-testid="edit-profile">{profile?.onboarded ? 'Avatar ve takımı değiştir' : 'Avatar ve takım seç'}</button>
          <button type="button" role="menuitem" className="btn ghost sm" onClick={async () => { setOpen(false); await signOut(); }} data-testid="sign-out">Çıkış yap</button>
        </div>
      )}
    </div>
  );
}

/** Çevrimiçi tablo notlarında kullanılan kısa “Giriş yap” düğmesi (giriş penceresini açar). */
export function SignInInline({ label = 'Giriş yap' }: { label?: string }) {
  const { enabled, user, signIn } = useAuth();
  if (!enabled || user) return null;
  return <button type="button" className="btn primary sm" onClick={() => signIn()}>{label}</button>;
}
