/**
 * Uygulama kabuğu: üst çubuk (logo, altın/elmas, profil), ana sayfa (Oyna), Profil sekmesi ve alt sekme çubuğu.
 * Ana sayfa sade: modlar yalnızca isim + küçük görselle; ayrıntılar her modun kendi sahnesinde.
 */
import { useEffect, useState } from 'react';
import type { GameRecord } from '../types';
import { ModeIcon, type ModeId } from './ModeArt';
import { CurrencyChip } from './Shop';
import { JokerChip } from './Jokers';
import { SoundToggle } from './common';
import { AccountButton } from './Account';
import { LegalModal, type LegalDoc } from './Legal';
import { CONTACT_EMAIL } from '../lib/legal';
import { useAuth } from '../contexts/AuthContext';
import { ProfileAchievements } from './Achievements';
import { formatCountdown, msUntilNextDay } from '../lib/daily';
import { MODE_TITLE } from '../lib/duel/engine';

export type Tab = 'home' | 'shop' | 'profile';

export function Logo() {
  return (
    <span className="logo" aria-label="futbolik">
      <span aria-hidden="true">futb</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="currentColor" strokeWidth="2" /><path d="M12 7.2l4.2 3-1.6 4.9H9.4L7.8 10.2z" fill="currentColor" /></svg>
      <span aria-hidden="true">lik</span>
    </span>
  );
}

export function AppHeader({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <header className="app-head">
      <button type="button" className="logo-btn" onClick={() => onTab('home')} aria-label="Ana sayfa"><Logo /></button>
      <div className="app-head-r">
        <CurrencyChip on={tab === 'shop'} onOpen={() => onTab('shop')} />
        <button type="button" className={`head-prof${tab === 'profile' ? ' on' : ''}`} onClick={() => onTab('profile')} aria-label="Profil" data-testid="head-profile">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="8" /><path d="M12 8l3 2.2-1.1 3.5h-3.8L9 10.2z" fill="currentColor" stroke="none" /></svg>
        </button>
      </div>
    </header>
  );
}

const TABS: { t: Tab; l: string; icon: JSX.Element }[] = [
  { t: 'home', l: 'Oyna', icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 7.5l4 3-1.5 4.5h-5L8 10.5z" fill="currentColor" stroke="none" /></svg> },
  { t: 'shop', l: 'Mağaza', icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 9h16l-1.2 11H5.2z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></svg> },
  { t: 'profile', l: 'Profil', icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></svg> },
];

export function TabBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="Ana menü">
      {TABS.map(({ t, l, icon }) => (
        <button key={t} type="button" className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => onTab(t)} data-testid={`tab-${t}`}>
          <span aria-hidden="true">{icon}</span>{l}
        </button>
      ))}
    </nav>
  );
}

function useCountdown(): number {
  const [ms, setMs] = useState(() => msUntilNextDay());
  useEffect(() => { const t = setInterval(() => setMs(msUntilNextDay()), 30000); return () => clearInterval(t); }, []);
  return ms;
}

function ModeCard({ id, title, onOpen, wide, star }: { id: ModeId; title: string; onOpen: (id: ModeId) => void; wide?: boolean; star?: string }) {
  return (
    <button type="button" className={`mode-card mc-${id}${wide ? ' wide' : ''}${star ? ' star' : ''}`} onClick={() => onOpen(id)} data-testid={`mode-${id}`}>
      <ModeIcon id={id} />
      <b>{title}{star && <small className="mode-star">{star}</small>}</b>
      {wide && <svg className="chev" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M7 4l6 6-6 6" /></svg>}
    </button>
  );
}

export function HomeScreen({ onOpen, onDaily, dailyDone, online }: { onOpen: (id: ModeId) => void; onDaily: () => void; dailyDone: boolean; online: boolean }) {
  const { user } = useAuth();
  const left = useCountdown();
  const [hh, mm] = formatCountdown(left).split(':').map(Number);
  const first = user?.name.split(/\s+/)[0];
  return (
    <div className="home">
      <p className="home-hi">{first ? <>Merhaba <b>{first}</b>, bugün ne oynuyoruz?</> : 'Bugün ne oynuyoruz?'}</p>

      <button type="button" className="hd-card" onClick={onDaily} data-testid="home-daily">
        <svg className="hd-pitch" viewBox="0 0 230 180" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2"><rect x="10" y="10" width="210" height="160" rx="6" /><line x1="115" y1="10" x2="115" y2="170" /><circle cx="115" cy="90" r="32" /><rect x="10" y="55" width="36" height="70" /><rect x="184" y="55" width="36" height="70" /></svg>
        <span className="hd-chip">Günlük · 5 soru</span>
        <b className="hd-title">Günün Meydan Okuması</b>
        <span className="hd-row">
          <span>{dailyDone ? 'Bugün oynadın · ' : ''}Yenilenmesine {hh} sa {mm} dk</span>
          <span className="hd-go">{dailyDone ? 'Sonuç' : 'Oyna'} <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5l8 5.5-8 5.5z" fill="currentColor" /></svg></span>
        </span>
      </button>

      <section className="home-sec" aria-labelledby="h-solo">
        <h2 id="h-solo">Tek kişilik</h2>
        <div className="mode-grid">
          <ModeCard id="hl" title="Hangisi Daha Fazla?" onOpen={onOpen} />
          <ModeCard id="gf" title="Gizemli Futbolcu" onOpen={onOpen} />
          <ModeCard id="kp" title="Kariyer Yolu" onOpen={onOpen} />
          <ModeCard id="cw" title="Çengel Bulmaca" onOpen={onOpen} />
        </div>
      </section>

      <section className="home-sec" aria-labelledby="h-duo">
        <h2 id="h-duo">İki kişilik</h2>
        <ModeCard id="xox" title="Futbol X-O-X" onOpen={onOpen} wide star="Yıldız mod" />
        <ModeCard id="bomba" title="Saatli Bomba" onOpen={onOpen} wide star="Yeni" />
        <ModeCard id="yakin" title="Yakın Olan Kazanır" onOpen={onOpen} wide />
        <div className="mode-grid">
          <ModeCard id="teams" title={MODE_TITLE.teams.replace(', ', ',\n')} onOpen={onOpen} />
          <ModeCard id="teamNat" title={MODE_TITLE.teamNat.replace(/, (?=1 Futbolcu)/, ',\n')} onOpen={onOpen} />
        </div>
      </section>

      <section className="home-sec" aria-labelledby="h-group">
        <h2 id="h-group">Arkadaşlarla</h2>
        <ModeCard id="tabu" title="Futbol Tabu" onOpen={onOpen} wide />
      </section>

      {online && (
        <button type="button" className="home-online" onClick={() => onOpen('online')} data-testid="mode-online">
          <ModeIcon id="online" />
          <span><b>Online oyna</b><small>Rakip bul ya da arkadaşını davet et</small></span>
          <svg className="chev" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M7 4l6 6-6 6" /></svg>
        </button>
      )}
    </div>
  );
}

/* ------------------------------ Profil sekmesi ------------------------------ */

export function ProfileScreen({ history, onClearHistory }: { history: GameRecord[]; onClearHistory: () => void }) {
  const auth = useAuth();
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  return (
    <div className="profile-tab">
      <h1 className="tab-title">Profil</h1>
      {auth.enabled && (
        <section className="scene-card prof-row">
          <div><b>Hesap</b><small>{auth.user ? 'Skorların çevrimiçi tablolara bu adla yazılır.' : 'Giriş yap; skorların çevrimiçi tablolara yazılsın.'}</small></div>
          <AccountButton />
        </section>
      )}
      <ProfileAchievements />
      <section className="scene-card prof-row">
        <div><b>Jokerlerin</b><small>Süre Dondur ve Harf Aç. Dokun, günlük jokerini al.</small></div>
        <JokerChip />
      </section>
      <section className="scene-card prof-row">
        <div><b>Ses</b><small>Dokunma ve oyun sesleri</small></div>
        <SoundToggle />
      </section>
      <section className="scene-card prof-links">
        <button type="button" className="prof-link" onClick={() => setLegal('iletisim')} data-testid="prof-contact">
          <span><b>İletişim</b><small>{CONTACT_EMAIL}</small></span><i aria-hidden="true">›</i>
        </button>
        <button type="button" className="prof-link" onClick={() => setLegal('kvkk')} data-testid="prof-kvkk">
          <span><b>KVKK Aydınlatma Metni</b><small>Kişisel verilerin nasıl işlenir</small></span><i aria-hidden="true">›</i>
        </button>
        <button type="button" className="prof-link" onClick={() => setLegal('gizlilik')} data-testid="prof-privacy">
          <span><b>Gizlilik Politikası</b><small>Hangi verileri topluyoruz, nerede saklıyoruz</small></span><i aria-hidden="true">›</i>
        </button>
        <button type="button" className="prof-link" onClick={() => setLegal('kosullar')} data-testid="prof-terms">
          <span><b>Kullanım Koşulları</b><small>Kurallar, hesap silme, sorumluluk</small></span><i aria-hidden="true">›</i>
        </button>
      </section>

      {history.length > 0 && (
        <section className="scene-card">
          <div className="row between"><h2>Son oyunlar</h2><button className="btn ghost sm" onClick={onClearHistory}>Temizle</button></div>
          <ul className="history">
            {history.slice(0, 8).map((h) => (
              <li key={h.id}>
                <span className="h-date">{new Date(h.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</span>
                <span className={h.winner === 0 ? 'h-win' : ''}>{h.names[0]}</span>
                <span className="h-score">{h.scores[0]} - {h.scores[1]}</span>
                <span className={h.winner === 1 ? 'h-win' : ''}>{h.names[1]}</span>
                <span className="muted h-rounds">{h.mode === 'daily' ? 'Günlük' : `${h.rounds} raund`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {legal && <LegalModal doc={legal} onClose={() => setLegal(null)} />}
      {auth.enabled && auth.user && <DeleteAccount />}
      <p className="prof-foot">futbolik · ARCAVE Studios · <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a><br />Veriler bağlantısı verilen kaynaklardan elle derlenmiştir; canlı veri bağlantısı yoktur.</p>
    </div>
  );
}

/** Profil sekmesinin en altındaki “Hesabımı Sil” düğmesi ve onay penceresi (App Store / Google Play zorunluluğu). */
function DeleteAccount() {
  const { deleteAccount } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const close = () => { if (!busy) { setOpen(false); setErr(''); } };
  return (
    <>
      <button type="button" className="btn danger prof-delete" onClick={() => setOpen(true)} data-testid="delete-account">Hesabımı Sil</button>
      {open && (
        <div className="modal-back" onClick={close}>
          <div className="modal small del-confirm" role="alertdialog" aria-modal="true" aria-labelledby="del-title" onClick={(ev) => ev.stopPropagation()} data-testid="delete-confirm">
            <h3 id="del-title">Hesabımı Sil</h3>
            <p>Hesabını silmek istediğine emin misin? Bu işlem geri alınamaz. Tüm verilerin silinecek.</p>
            {err && <p className="err small">{err}</p>}
            <div className="row end">
              <button type="button" className="btn ghost" onClick={close} disabled={busy} autoFocus>Vazgeç</button>
              <button type="button" className="btn danger" disabled={busy} data-testid="delete-ok"
                onClick={async () => {
                  setBusy(true); setErr('');
                  const r = await deleteAccount();
                  setBusy(false);
                  if (r.ok) setOpen(false); else setErr(r.message);
                }}>{busy ? 'Siliniyor…' : 'Evet, hesabımı sil'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
