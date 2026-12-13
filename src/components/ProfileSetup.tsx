/**
 * Kayıt sonrası karşılama (ve hesap menüsünden "Avatar ve takım"): önce hazır avatarlardan biri, sonra tutulan takım.
 * Seçimler Supabase profiline yazılır (set_profile_choices) ve liderlik tablolarında / çevrimiçi maçlarda görünür.
 */
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { AVATARS, FAVORITE_GROUPS, SHOP_AVATARS, favoriteTeamName } from '../data/profileOptions';
import { useEconomy } from '../contexts/EconomyContext';
import { itemId } from '../data/shop';
import { Avatar } from './Avatar';

export function ProfileSetup({ hidden = false }: { hidden?: boolean }) {
  const auth = useAuth();
  if (!auth.enabled || !auth.user || !auth.profileDialog || hidden) return null;
  return <ProfileSetupBody key={auth.profileDialog} mode={auth.profileDialog} />;
}

function ProfileSetupBody({ mode }: { mode: 'welcome' | 'edit' }) {
  const { user, profile, saveProfile, closeProfile } = useAuth();
  const { owned } = useEconomy();
  // Mağazadan alınan avatarlar listenin başında
  const choices = useMemo(() => [...SHOP_AVATARS.filter((a) => owned.has(itemId('avatar', a.id)) || a.id === profile?.avatar), ...AVATARS], [owned, profile?.avatar]);
  // İlk kez açılışta rastgele bir avatar önerilir; kullanıcı değiştirebilir.
  const initialAvatar = useMemo(() => profile?.avatar ?? AVATARS[Math.floor(Math.random() * AVATARS.length)].id, [profile?.avatar]);
  const [avatar, setAvatar] = useState<string>(initialAvatar);
  const [team, setTeam] = useState<string | null>(profile?.team ?? null);
  const [step, setStep] = useState<0 | 1>(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) closeProfile(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, closeProfile]);

  const name = user?.name || 'Oyuncu';
  const first = name.split(/\s+/)[0] || name;

  const save = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    const r = await saveProfile(avatar, team);
    setBusy(false);
    if (!r.ok) setErr(r.message);
  };

  const title = mode === 'welcome' ? `Hoş geldin, ${first}!` : 'Avatar ve takım';

  return (
    <div className="modal-back" onClick={() => { if (!busy) closeProfile(); }}>
      <div className="modal small auth-modal prof-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} data-testid="profile-dialog">
        <div className="auth-head">
          <h3>{title}</h3>
          <button type="button" className="auth-x" aria-label="Kapat" onClick={closeProfile} disabled={busy}>×</button>
        </div>
        <div className="prof-steps" aria-hidden="true"><span className={step === 0 ? 'on' : 'done'} /><span className={step === 1 ? 'on' : ''} /></div>

        {step === 0 ? (
          <>
            <div className="prof-preview">
              <Avatar id={avatar} name={name} size={64} />
              <div><b>{name}</b><span className="muted small">{mode === 'welcome' ? 'Önce bir avatar seç. ' : ''}Avatarın liderlik tablolarında ve çevrimiçi maçlarda adının yanında görünür.</span></div>
            </div>
            <div className="prof-avatars" role="radiogroup" aria-label="Avatar">
              {choices.map((a) => (
                <button key={a.id} type="button" role="radio" aria-checked={avatar === a.id} className={`prof-av${avatar === a.id ? ' on' : ''}${a.tier && a.tier !== 'free' ? ' prem ' + a.tier : ''}`}
                  onClick={() => setAvatar(a.id)} title={a.label} data-testid={`avatar-${a.id}`}>
                  <Avatar id={a.id} size={48} />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
            <button type="button" className="btn primary auth-submit" onClick={() => setStep(1)} data-testid="profile-next">Devam</button>
          </>
        ) : (
          <>
            <p className="muted small">Hangi takımı tutuyorsun? Seçtiğin takım profilinde ve tablolarda adının altında görünür. İstersen boş bırakabilirsin.</p>
            <div className="prof-teams" role="radiogroup" aria-label="Tuttuğun takım">
              <button type="button" role="radio" aria-checked={team === null} className={`chip prof-none${team === null ? ' on' : ''}`} onClick={() => setTeam(null)} data-testid="team-none">Takım seçmiyorum</button>
              {FAVORITE_GROUPS.map((g) => (
                <div key={g.code} className="prof-group">
                  <p className="prof-league">{g.country} · {g.league}</p>
                  <div className="prof-chips">
                    {g.teams.map((t) => (
                      <button key={t.id} type="button" role="radio" aria-checked={team === t.id} className={`chip${team === t.id ? ' on' : ''}`}
                        onClick={() => setTeam(t.id)} data-testid={`team-${t.id}`}>{t.name}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {err && <p className="err" role="alert" data-testid="profile-error">{err}</p>}
            <div className="prof-actions">
              <button type="button" className="btn ghost" onClick={() => setStep(0)} disabled={busy}>← Geri</button>
              <button type="button" className="btn primary" onClick={save} disabled={busy} data-testid="profile-save">
                {busy ? 'Kaydediliyor…' : team ? `Kaydet · ${favoriteTeamName(team)}` : 'Kaydet'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
