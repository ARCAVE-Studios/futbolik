/**
 * Oda kodlu çevrimiçi düello: lobi (oda kur / koda katıl), bekleme odası ve oyun ekranı.
 * Yalnızca web derlemesinde (__SUPABASE__) görünür; iki oyuncu da Google ile giriş yapmış olmalı.
 *
 * Oyun ekranı yerel düelloyla aynıdır (DuelPlay); farkı oturumun OnlineDuelSession olmasıdır.
 * Odadayken adres çubuğunda ?oda=KOD durur: sayfa yenilenirse aynı odaya geri girilir.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { sfx } from '../lib/fx';
import { MODE_TITLE, TARGET_SCORE, type DuelMode } from '../lib/duel/engine';
import { OnlineDuelSession, normalizeRoomCode, RECONNECT_MS, ROOM_CODE_LEN, type NetState } from '../lib/duel/online';
import { createRoom, joinRoom, leaveRoom, openTransport, ROOM_ERROR_TEXT, RoomError, type RoomInfo } from '../lib/duel/room';
import { POOL_INFO } from '../data/players/pool';
import { ALL_TEAMS } from '../data/leagues';
import { NATIONS } from '../data/nations';
import { DuelPlay, getWorld } from './Duel';

/** İki oyuncunun aynı veri tabanıyla oynadığını doğrulamak için (eski önbellekli sürüm ile yeni sürüm eşleşmesin) */
const DATA_VERSION = `${POOL_INFO.asOf}:${POOL_INFO.players}:${ALL_TEAMS.length}:${NATIONS.length}`;
/** Google girişi sayfayı yeniden yüklediği için katılınacak kod burada bekletilir */
const PENDING_KEY = 'fsg.duel.pending';

/**
 * Açılışta: adres çubuğundaki ?oda=KOD ya da girişten önce bekletilen istek.
 * null = çevrimiçi düelloya gidilmez; { code: null } = online lobiyi aç; { code } = o odaya gir.
 */
export function takeOnlineIntent(): { code: string | null } | null {
  let pending: string | null = null;
  try { pending = sessionStorage.getItem(PENDING_KEY); sessionStorage.removeItem(PENDING_KEY); } catch { /* yoksay */ }
  let fromUrl: string | null = null;
  try { fromUrl = new URL(window.location.href).searchParams.get('oda'); } catch { /* yoksay */ }
  const code = normalizeRoomCode(fromUrl) || normalizeRoomCode(pending);
  if (code) return { code };
  if (fromUrl) setRoomInUrl(null);
  return pending ? { code: null } : null;
}

function setRoomInUrl(code: string | null) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('oda', code); else url.searchParams.delete('oda');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* yoksay */ }
}

export const inviteLink = (code: string) => `${window.location.origin}${window.location.pathname}?oda=${code}`;

type Phase = { k: 'menu' } | { k: 'busy'; msg: string } | { k: 'room'; info: RoomInfo; session: OnlineDuelSession };

export function OnlineDuel({ mode, joinCode, onActiveChange, onHome, onLocal }: {
  mode: DuelMode; joinCode: string | null; onActiveChange: (a: boolean) => void; onHome: () => void; onLocal: () => void;
}) {
  const auth = useAuth();
  const [phase, setPhase] = useState<Phase>({ k: 'menu' });
  const [error, setError] = useState('');
  const [roomMode, setRoomMode] = useState<DuelMode>(mode);
  const autoJoined = useRef(false);

  const session = phase.k === 'room' ? phase.session : null;
  const net = useNetOf(session);
  const started = useHasState(session);

  // Oyun sürerken üst menüdeki "Oyundan çık" onayı devreye girsin
  useEffect(() => { onActiveChange(!!session && !net?.ended); }, [session, net?.ended, onActiveChange]);
  useEffect(() => () => { onActiveChange(false); }, [onActiveChange]);

  // Bileşenden çıkılırsa (ana ekrana dönüş, "Oyundan çık") odadan da çıkılır
  useEffect(() => {
    if (phase.k !== 'room') return;
    const { session: s, info } = phase;
    return () => { s.leave(); void leaveRoom(info.code); setRoomInUrl(null); };
  }, [phase]);

  const enter = useCallback(async (how: { create: DuelMode } | { join: string }) => {
    if (!auth.user) return;
    setError('');
    setPhase({ k: 'busy', msg: 'create' in how ? 'Oda kuruluyor…' : 'Odaya giriliyor…' });
    try {
      // Futbolcu havuzu ilk kez açılırken arayüz donmasın diye bir kare bekle
      await new Promise((r) => setTimeout(r, 30));
      const world = getWorld();
      const info = 'create' in how ? await createRoom(how.create) : await joinRoom(how.join);
      const transport = await openTransport(info.code, auth.user.id);
      const session = new OnlineDuelSession({
        role: info.role, code: info.code, mode: info.mode, selfName: auth.user.name, transport, world, version: DATA_VERSION,
      });
      setRoomInUrl(info.code);
      setPhase({ k: 'room', info, session });
    } catch (e) {
      console.warn('[online düello]', e);
      setError(e instanceof RoomError ? ROOM_ERROR_TEXT[e.reason] : ROOM_ERROR_TEXT.unavailable);
      setPhase({ k: 'menu' });
      if ('join' in how) setRoomInUrl(null);
    }
  }, [auth.user]);

  // Davet bağlantısıyla gelindiyse giriş yapılınca odaya otomatik gir
  useEffect(() => {
    if (!joinCode || autoJoined.current || !auth.ready || !auth.user) return;
    autoJoined.current = true;
    void enter({ join: joinCode });
  }, [joinCode, auth.ready, auth.user, enter]);

  const leave = () => { setPhase({ k: 'menu' }); };
  const goHome = () => { setPhase({ k: 'menu' }); onHome(); };

  if (!auth.enabled) {
    return <div className="duel"><section className="panel"><p>{ROOM_ERROR_TEXT.unavailable}</p><button className="btn ghost" onClick={onLocal}>Aynı cihazda oyna</button></section></div>;
  }
  if (!auth.ready) return <div className="duel"><section className="panel duel-wait"><span className="fx-loading">Oturum kontrol ediliyor…</span></section></div>;

  if (!auth.user) {
    return (
      <div className="duel online-lobby">
        <section className="panel duel-intro">
          <p className="kicker">Online düello · Oda kodu ile</p>
          <h1>Arkadaşınla online oyna</h1>
          <p className="lede">Online odalar için Google ile giriş yapman gerekiyor. Giriş yaptıktan sonra bu ekrana geri dönersin{joinCode ? <> ve <b>{joinCode}</b> odasına otomatik girersin</> : null}.</p>
          {auth.error && <p className="err">{auth.error}</p>}
          <div className="row wrap">
            <button className="btn primary big" data-testid="online-signin" onClick={() => {
              try { if (joinCode) sessionStorage.setItem(PENDING_KEY, joinCode); else sessionStorage.setItem(PENDING_KEY, 'MENU'); } catch { /* yoksay */ }
              void auth.signIn();
            }}>Google ile giriş yap</button>
            <button className="btn ghost big" onClick={onLocal}>Aynı cihazda oyna</button>
          </div>
        </section>
      </div>
    );
  }

  if (phase.k === 'busy') return <div className="duel"><section className="panel duel-wait" data-testid="online-busy"><span className="fx-loading">{phase.msg}</span></section></div>;

  if (phase.k === 'room') {
    const { session: s, info } = phase;
    if (!started || !net) return <WaitingRoom info={info} net={net} onLeave={leave} />;
    return (
      <DuelPlay key={net.game} session={s} onReplay={() => s.rematch()} onHome={goHome}
        banner={<NetBanner net={net} onReconnect={() => s.reconnect()} onLeave={goHome} />} />
    );
  }

  return (
    <div className="duel online-lobby">
      <section className="panel duel-intro">
        <p className="kicker">Online düello · Oda kodu ile · İlk {TARGET_SCORE} puan kazanır</p>
        <h1>Arkadaşınla online oyna</h1>
        <p className="lede">Bir oda kur ve kodu arkadaşına gönder ya da arkadaşının verdiği kodla odaya katıl. Rastgele eşleşme yok: yalnızca kodu bilen arkadaşın girebilir.</p>
        <p className="muted">Giriş yapan: <b>{auth.user.name}</b> · Rakibin bu adı görür.</p>
      </section>
      {error && <p className="err panel" role="alert" data-testid="online-error">{error}</p>}
      <div className="online-cards">
        <section className="panel online-card">
          <h2>Oda kur</h2>
          <div className="seg sm online-mode" role="radiogroup" aria-label="Oyun modu">
            {(['teams', 'teamNat'] as DuelMode[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={roomMode === m} className={roomMode === m ? 'on' : ''} onClick={() => setRoomMode(m)}>{MODE_TITLE[m]}</button>
            ))}
          </div>
          <p className="muted">Odayı kuran 1. oyuncu olur; rakibin 2. oyuncu.</p>
          <button className="btn primary big" onClick={() => { sfx.start(); void enter({ create: roomMode }); }} data-testid="online-create">Oda kur</button>
        </section>
        <JoinCard onJoin={(c) => void enter({ join: c })} />
      </div>
      <p className="center"><button className="btn ghost" onClick={onLocal}>Aynı cihazda oyna</button></p>
    </div>
  );
}

function JoinCard({ onJoin }: { onJoin: (code: string) => void }) {
  const [v, setV] = useState('');
  const code = normalizeRoomCode(v);
  const bad = v.replace(/[\s-]/g, '').length >= ROOM_CODE_LEN && !code;
  return (
    <form className="panel online-card" onSubmit={(e) => { e.preventDefault(); if (code) onJoin(code); }}>
      <h2>Koda katıl</h2>
      <label htmlFor="room-code" className="muted">Arkadaşının verdiği {ROOM_CODE_LEN} haneli kod</label>
      <input id="room-code" className="online-code-input" value={v} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        placeholder="ÖRN. K7M2Q" onChange={(e) => setV(e.target.value.toUpperCase())} data-testid="online-code" />
      {bad && <p className="err">Kod {ROOM_CODE_LEN} karakter olmalı; harf ve 2–9 arası rakamlar (I, O, 0, 1 kullanılmaz).</p>}
      <button className="btn primary big" type="submit" disabled={!code} data-testid="online-join">Katıl</button>
    </form>
  );
}

function WaitingRoom({ info, net, onLeave }: { info: RoomInfo; net: NetState | null; onLeave: () => void }) {
  const [copied, setCopied] = useState('');
  const link = inviteLink(info.code);
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(`${what} kopyalandı.`); } catch { setCopied('Kopyalanamadı; kodu elle paylaş.'); }
  };
  const share = async () => {
    const text = `FutbolIQ'da ${MODE_TITLE[info.mode]} düellosuna gel! Oda kodu: ${info.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'FutbolIQ düello', text, url: link }); return; } catch { /* iptal */ } }
    await copy(`${text}\n${link}`, 'Davet');
  };
  const link0 = net?.link ?? 'connecting';
  const ended = net?.ended;
  return (
    <div className="duel online-lobby">
      <section className="panel online-room" data-testid="online-room">
        <p className="kicker">{MODE_TITLE[info.mode]} · {info.role === 'host' ? 'Odanı kurdun' : 'Odaya girdin'}</p>
        {info.role === 'host' ? (
          <>
            <h1>Kodu arkadaşına gönder</h1>
            <div className="online-code" aria-label={`Oda kodu ${info.code.split('').join(' ')}`} data-testid="online-room-code">
              {info.code.split('').map((ch, i) => <span key={i}>{ch}</span>)}
            </div>
            <div className="row center wrap">
              <button className="btn primary" onClick={share} data-testid="online-share">Davet gönder</button>
              <button className="btn ghost" onClick={() => copy(info.code, 'Kod')}>Kodu kopyala</button>
              <button className="btn ghost" onClick={() => copy(link, 'Bağlantı')}>Bağlantıyı kopyala</button>
            </div>
            {copied && <p className="hint center" role="status">{copied}</p>}
          </>
        ) : (
          <h1>{info.hostName} ile maç</h1>
        )}
        <p className="online-status" role="status">
          {ended === 'version' ? <span className="err">Rakibinle farklı uygulama sürümlerini kullanıyorsunuz. İkiniz de sayfayı yenileyip tekrar deneyin.</span>
            : ended === 'opponent-left' || ended === 'opponent-quit' ? <span className="err">{info.role === 'host' ? 'Rakibin' : 'Oda sahibi'} odadan ayrıldı.</span>
            : link0 === 'offline' ? <span className="err">Sunucuya bağlanılamadı. İnternetini kontrol et; bağlantı gelince kendiliğinden devam eder.</span>
            : link0 === 'connecting' ? <span className="fx-loading">Odaya bağlanılıyor…</span>
            : info.role === 'host' ? <span className="fx-loading">Arkadaşının katılması bekleniyor…</span>
            : <span className="fx-loading">{info.hostName} bekleniyor…</span>}
        </p>
        <p className="hint center">Arkadaşın da Google ile giriş yapmış olmalı. Oda 6 saat açık kalır.</p>
        <p className="center"><button className="btn ghost" onClick={onLeave} data-testid="online-leave">Odayı kapat</button></p>
      </section>
    </div>
  );
}

/** Oyun sırasında bağlantı uyarıları: rakip düştü (geri sayım), bizim bağlantımız koptu, maç bağlantı yüzünden bitti. */
function NetBanner({ net, onReconnect, onLeave }: { net: NetState; onReconnect: () => void; onLeave: () => void }) {
  const [now, setNow] = useState(Date.now());
  const active = net.pausedSince !== null || net.link !== 'online';
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [active]);
  const oppName = net.opponent?.name || 'Rakibin';
  if (net.ended === 'left') return null;
  if (net.ended) {
    const msg = net.ended === 'opponent-quit' ? `${oppName} odadan çıktı. Maç sonuçlanmadı.`
      : net.ended === 'opponent-left' ? `${oppName} ${RECONNECT_MS / 1000} saniye içinde geri dönmedi. Maç sonuçlanmadı.`
      : net.ended === 'lost' ? 'Bağlantın uzun süre kurulamadı. Maç sonuçlanmadı.'
      : 'Rakibinle farklı uygulama sürümlerini kullanıyorsunuz. İkiniz de sayfayı yenileyin.';
    return (
      <div className="net-banner ended" role="alert" data-testid="net-ended">
        <p>{msg}</p>
        <button className="btn primary" onClick={onLeave}>Ana ekran</button>
      </div>
    );
  }
  if (net.link !== 'online') {
    return (
      <div className="net-banner" role="alert" data-testid="net-offline">
        <p><span className="fx-loading">Bağlantın koptu, yeniden bağlanılıyor…</span> Oyun duraklatıldı.</p>
        <button className="btn ghost sm" onClick={onReconnect}>Yeniden bağlan</button>
      </div>
    );
  }
  if (net.pausedSince !== null) {
    const left = Math.max(0, Math.ceil((RECONNECT_MS - (now - net.pausedSince)) / 1000));
    return (
      <div className="net-banner" role="alert" data-testid="net-paused">
        <p><b>{oppName}</b> bağlantısı koptu. Oyun duraklatıldı; geri dönmesi bekleniyor ({left} sn).</p>
      </div>
    );
  }
  return null;
}

function useNetOf(session: OnlineDuelSession | null): NetState | null {
  const [n, setN] = useState<NetState | null>(session ? session.getNet() : null);
  useEffect(() => { setN(session ? session.getNet() : null); return session ? session.subscribeNet(setN) : undefined; }, [session]);
  return n;
}

function useHasState(session: OnlineDuelSession | null): boolean {
  const [has, setHas] = useState(!!session?.hasState());
  useEffect(() => {
    if (!session) { setHas(false); return; }
    setHas(session.hasState());
    const a = session.subscribe(() => setHas(true));
    const b = session.subscribeNet(() => setHas(session.hasState()));
    return () => { a(); b(); };
  }, [session]);
  return has;
}
