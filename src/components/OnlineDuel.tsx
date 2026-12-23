/**
 * Çevrimiçi oyun: lobi (rakip bul / oda kur / koda katıl), rakip arama, bekleme odası ve oyun ekranı.
 * "Rakip bul": find_match kuyruğu (supabase/migrations/014_matchmaking_hardening.sql). Eşleşince sunucu odayı kurar; oyun oda
 * kodlu oyunla aynıdır (aynı oturum ve kanal), yalnızca kod paylaşılmaz.
 * Modlar: iki düello modu, "Yakın Olan Kazanır" (oda modu 'yakin', oyun ekranı src/components/OnlineQuiz.tsx) ve
 * Futbol X-O-X (oda modu 'xox', oyun ekranı src/components/XoxOnline.tsx) ve Saatli Bomba (oda modu 'bomba',
 * oyun ekranı src/components/BombaOnline.tsx).
 * Yalnızca web derlemesinde (__SUPABASE__) görünür; iki oyuncu da giriş yapmış olmalı (e-posta ya da Google).
 *
 * Oyun ekranı yerel düelloyla aynıdır (DuelPlay); farkı oturumun OnlineDuelSession olmasıdır.
 * Odadayken adres çubuğunda ?oda=KOD durur: sayfa yenilenirse aynı odaya geri girilir.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Scene, SceneButton, SceneSeg } from './Scene';
import { ModeIcon, SceneArt } from './ModeArt';
import { useAuth } from '../contexts/AuthContext';
import { useEconomy } from '../contexts/EconomyContext';
import { sfx } from '../lib/fx';
import { MODE_TITLE, TARGET_SCORE } from '../lib/duel/engine';
import { OnlineDuelSession, normalizeRoomCode, PROTOCOL, RECONNECT_MS, ROOM_CODE_LEN, ROOM_MODES, type NetState, type RoomMode } from '../lib/duel/online';
import { OnlineQuizSession, quizBankVersion } from '../lib/quiz/online';
import { QUIZ_DEFAULT_ROUNDS, QUIZ_GUESS_MS, QUIZ_ROUND_OPTIONS } from '../lib/quiz/engine';
import { DEFAULT_QUESTIONS } from '../data/questions';
import { cancelMatch, createRoom, findMatch, isRoomClosed, isTransient, joinRoom, leaveRoom, openTransport, ROOM_ERROR_TEXT, RoomError, type RoomInfo } from '../lib/duel/room';
import { POOL_INFO } from '../data/players/pool';
import { ALL_TEAMS } from '../data/leagues';
import { NATIONS } from '../data/nations';
import { DuelPlay, getWorld } from './Duel';
import { QuizPlay } from './OnlineQuiz';
import { XoxOnlinePlay } from './XoxOnline';
import { getXoxWorld } from './Xox';
import { OnlineXoxSession, XOX_MATCH_DEFAULTS, XOX_ONLINE_SECS, XOX_ONLINE_TARGETS, cleanXoxSettings, xoxDataVersion, type OnlineXoxSettings } from '../lib/xoxOnline';
import { DIFFICULTY_LABEL, type Difficulty } from '../lib/xox';
import { BombaOnlinePlay } from './BombaOnline';
import { getBombaWorld } from './Bomba';
import { OnlineBombaSession, bombaDataVersion } from '../lib/bombaOnline';
import { BOMBA_BANK_MS, BOMBA_INC_MS, BOMBA_TARGET } from '../lib/bomba';

export const ROOM_MODE_TITLE: Record<RoomMode, string> = { ...MODE_TITLE, yakin: 'Yakın Olan Kazanır', xox: 'Futbol X-O-X', bomba: 'Saatli Bomba' };
const isQuiz = (m: RoomMode) => m === 'yakin';

/** İki oyuncunun aynı veri tabanıyla oynadığını doğrulamak için (eski önbellekli sürüm ile yeni sürüm eşleşmesin) */
const DATA_VERSION = `${POOL_INFO.asOf}:${POOL_INFO.players}:${ALL_TEAMS.length}:${NATIONS.length}`;
/** Google girişi sayfayı yeniden yüklediği için katılınacak kod burada bekletilir */
const PENDING_KEY = 'fsg.duel.pending';
/** Online "Yakın Olan Kazanır" için soru bankası sürümü (iki tarafta aynı yerleşik sorular olmalı) */
const QUIZ_VERSION = quizBankVersion(DEFAULT_QUESTIONS);
const ROUNDS_KEY = 'fsg.quizroom.rounds';
/** X-O-X: futbolcu havuzu + kupa listeleri sürümü */
const XOX_VERSION = xoxDataVersion();
const XOX_SETTINGS_KEY = 'fsg.xoxroom.settings';
/** Saatli Bomba: kural + veri sürümü */
const BOMBA_VERSION = bombaDataVersion();

/** Rakip ararken sunucuya kaç ms'de bir sorulur (aynı zamanda "hâlâ buradayım" sinyali; sunucu 15 sn'de düşürür) */
export const MATCH_POLL_MS = 2000;
/** Bu kadar sürede rakip çıkmazsa arama durur */
export const MATCH_GIVE_UP_MS = 3 * 60_000;
/** Eşleşilen rakip bu sürede odaya bağlanmazsa yeniden aranır */
export const MATCH_CONNECT_MS = 20_000;
/** Eşleşilen rakip vazgeçtiyse (oda kapandıysa) erken anlamak için bakma aralığı */
const MATCH_CHECK_MS = 3000;
/** Üst üste bu kadar geçici hatada arama durur (tek bir bağlantı kesintisi aramayı bitirmez) */
const MATCH_MAX_ERRORS = 5;
/** Üst üste bu kadar eşleşmede bağlantı kurulamazsa arama durur */
const MATCH_MAX_FAILS = 3;
/** Eşleştirme anahtarı: yalnızca aynı mod + aynı veri/soru sürümü + aynı protokoldeki oyuncular eşleşir */
const matchVersion = (m: RoomMode) => (isQuiz(m) ? `q:${QUIZ_VERSION}` : m === 'xox' ? XOX_VERSION : m === 'bomba' ? BOMBA_VERSION : `d:${DATA_VERSION}`) + `:p${PROTOCOL}`;

/**
 * Açılışta: adres çubuğundaki ?oda=KOD ya da girişten önce bekletilen istek.
 * null = çevrimiçi düelloya gidilmez; { code: null } = online lobiyi aç; { code } = o odaya gir.
 */
export function takeOnlineIntent(): { code: string | null; mode?: RoomMode } | null {
  let pending: string | null = null;
  try { pending = sessionStorage.getItem(PENDING_KEY); sessionStorage.removeItem(PENDING_KEY); } catch { /* yoksay */ }
  let fromUrl: string | null = null;
  try { fromUrl = new URL(window.location.href).searchParams.get('oda'); } catch { /* yoksay */ }
  const code = normalizeRoomCode(fromUrl) || normalizeRoomCode(pending);
  if (code) return { code };
  if (fromUrl) setRoomInUrl(null);
  if (!pending) return null;
  // Girişten önce lobide seçili olan mod ("MENU:yakin")
  const m = pending.split(':')[1] as RoomMode | undefined;
  return { code: null, mode: m && ROOM_MODES.includes(m) ? m : undefined };
}

function setRoomInUrl(code: string | null) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('oda', code); else url.searchParams.delete('oda');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* yoksay */ }
}

export const inviteLink = (code: string) => `${window.location.origin}${window.location.pathname}?oda=${code}`;

type RoomSession = OnlineDuelSession | OnlineQuizSession | OnlineXoxSession | OnlineBombaSession;
type Phase = { k: 'menu' } | { k: 'busy'; msg: string } | { k: 'search'; mode: RoomMode; since: number } | { k: 'room'; info: RoomInfo; session: RoomSession };

function loadRounds(): number {
  try { const n = Number(localStorage.getItem(ROUNDS_KEY)); if ((QUIZ_ROUND_OPTIONS as readonly number[]).includes(n)) return n; } catch { /* yoksay */ }
  return QUIZ_DEFAULT_ROUNDS;
}

function loadXoxSettings(): OnlineXoxSettings {
  try { return cleanXoxSettings(JSON.parse(localStorage.getItem(XOX_SETTINGS_KEY) || 'null')); } catch { return XOX_MATCH_DEFAULTS; }
}

export function OnlineDuel({ mode, joinCode, autoFind, onActiveChange, onHome, onBack, onLocal }: {
  mode: RoomMode; joinCode: string | null; onActiveChange: (a: boolean, live?: boolean) => void; onHome: () => void; onLocal: (m: RoomMode) => void;
  /** Düello sahnesinde "Rakip bul" seçildiyse: giriş yapılmışsa aramaya hemen başla */
  autoFind?: boolean;
  /** Sahnenin geri düğmesi (verilmezse ana sayfa) */
  onBack?: () => void;
}) {
  const auth = useAuth();
  const economy = useEconomy();
  const [phase, setPhase] = useState<Phase>({ k: 'menu' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [roomMode, setRoomMode] = useState<RoomMode>(mode);
  const [rounds, setRounds] = useState(loadRounds);
  const [xoxSet, setXoxSet] = useState(loadXoxSettings);
  const changeXox = (p: Partial<OnlineXoxSettings>) => {
    const n = { ...xoxSet, ...p };
    setXoxSet(n);
    try { localStorage.setItem(XOX_SETTINGS_KEY, JSON.stringify(n)); } catch { /* yoksay */ }
  };
  const autoJoined = useRef(false);

  const session = phase.k === 'room' ? phase.session : null;
  const net = useNetOf(session);
  const started = useHasState(session);

  // Oyun sürerken üst menüdeki "Oyundan çık" onayı devreye girsin
  // `live`: maç sürüyor; bu sırada çıkmak hükmen yenilgi olduğu için onay metni ona göre değişir
  useEffect(() => { onActiveChange(!!session && !net?.ended, !!net?.live); }, [session, net?.ended, net?.live, onActiveChange]);
  useEffect(() => () => { onActiveChange(false, false); }, [onActiveChange]);

  /** Son çıkış isteği (oda / kuyruk): yeni arama bunun bitmesini bekler, geç gelen çıkış yeni eşleşmeyi bozmaz */
  const exiting = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  /** Üst üste bağlantı kurulamayan eşleşme sayısı */
  const connectFails = useRef(0);

  // Bileşenden çıkılırsa (ana ekrana dönüş, "Oyundan çık") odadan da çıkılır
  useEffect(() => {
    if (phase.k !== 'room') return;
    const { session: s, info } = phase;
    return () => { s.leave(); exiting.current = leaveRoom(info.code); setRoomInUrl(null); };
  }, [phase]);

  const enter = useCallback(async (how: { create: RoomMode } | { join: string } | { matched: RoomInfo }) => {
    if (!auth.user) return;
    setError('');
    setNotice('');
    setPhase({ k: 'busy', msg: 'create' in how ? 'Oda kuruluyor…' : 'matched' in how ? 'Rakip bulundu, maça bağlanılıyor…' : 'Odaya giriliyor…' });
    let info: RoomInfo | null = 'matched' in how ? how.matched : null;
    try {
      // Futbolcu havuzu ilk kez açılırken arayüz donmasın diye bir kare bekle
      await new Promise((r) => setTimeout(r, 30));
      info ??= 'create' in how ? await createRoom(how.create) : await joinRoom((how as { join: string }).join);
      const transport = await openTransport(info.code, auth.user.id);
      // Bağlanırken ekrandan çıkıldıysa odada sahipsiz bir oturum kalmasın
      if (!mounted.current) { transport.close(); void leaveRoom(info.code); return; }
      const base = { role: info.role, code: info.code, selfName: auth.user.name, selfAvatar: auth.profile?.avatar ?? null, selfTeam: auth.profile?.team ?? null, selfLook: economy.look, transport };
      // Rastgele eşleşmede soru sayısını / X-O-X ayarlarını kimse seçmez: varsayılanlar kullanılır
      const session: RoomSession = info.mode === 'yakin'
        ? new OnlineQuizSession({ ...base, questions: DEFAULT_QUESTIONS, rounds: info.matched ? QUIZ_DEFAULT_ROUNDS : rounds, version: QUIZ_VERSION })
        : info.mode === 'xox'
          ? new OnlineXoxSession({ ...base, world: getXoxWorld(), settings: info.matched ? XOX_MATCH_DEFAULTS : xoxSet, version: XOX_VERSION })
          : info.mode === 'bomba'
            ? new OnlineBombaSession({ ...base, world: getBombaWorld(), version: BOMBA_VERSION })
          : new OnlineDuelSession({ ...base, mode: info.mode, world: getWorld(), version: DATA_VERSION });
      setRoomInUrl(info.code);
      setPhase({ k: 'room', info, session });
    } catch (e) {
      console.warn('[online düello]', e);
      // Eşleşilen ya da yeni kurulan odaya girilemedi: oda kapanır. Kodla girilen arkadaş odası açık kalır (yeniden denenebilir)
      if (info && !('join' in how)) exiting.current = leaveRoom(info.code);
      setError(e instanceof RoomError ? ROOM_ERROR_TEXT[e.reason] : ROOM_ERROR_TEXT.unavailable);
      setPhase({ k: 'menu' });
      if ('join' in how) setRoomInUrl(null);
    }
  }, [auth.user, auth.profile, economy.look, rounds, xoxSet]);

  // E-posta ile giriş sayfadan ayrılmadan biter: Google dönüşü için bekletilen isteği temizle
  useEffect(() => { if (auth.user) { try { sessionStorage.removeItem(PENDING_KEY); } catch { /* yoksay */ } } }, [auth.user]);

  // Davet bağlantısıyla gelindiyse giriş yapılınca odaya otomatik gir
  useEffect(() => {
    if (!joinCode || autoJoined.current || !auth.ready || !auth.user) return;
    autoJoined.current = true;
    void enter({ join: joinCode });
  }, [joinCode, auth.ready, auth.user, enter]);

  const enterRef = useRef(enter);
  enterRef.current = enter;

  // Rakip arama: MATCH_POLL_MS'de bir find_match. Vazgeçilirse / ekrandan çıkılırsa kuyruktan çıkılır.
  const searching = phase.k === 'search' ? phase : null;
  useEffect(() => {
    if (!searching) return;
    let stop = false;
    let errors = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (stop) return;
      if (Date.now() - searching.since > MATCH_GIVE_UP_MS) {
        stop = true;
        exiting.current = cancelMatch();
        setNotice('Şu an bu modda rakip bulunamadı. Biraz sonra tekrar dene ya da bir oda kurup kodu arkadaşına gönder.');
        setPhase({ k: 'menu' });
        return;
      }
      try {
        const info = await findMatch(searching.mode, matchVersion(searching.mode));
        errors = 0;
        if (info) {
          // Bu arada vazgeçildiyse kurulan oda kapatılır (rakip yeniden aramaya döner)
          if (stop) { void leaveRoom(info.code); return; }
          stop = true;
          sfx.correct();
          void enterRef.current({ matched: info });
          return;
        }
      } catch (e) {
        if (stop) return;
        console.warn('[rakip bul]', e);
        if (isTransient(e) && ++errors < MATCH_MAX_ERRORS) { timer = setTimeout(poll, MATCH_POLL_MS); return; }
        stop = true;
        exiting.current = cancelMatch();
        setError(e instanceof RoomError ? ROOM_ERROR_TEXT[e.reason] : ROOM_ERROR_TEXT.unavailable);
        setPhase({ k: 'menu' });
        return;
      }
      if (!stop) timer = setTimeout(poll, MATCH_POLL_MS);
    };
    void Promise.race([exiting.current, new Promise((r) => setTimeout(r, 3000))]).then(poll);
    return () => {
      if (timer) clearTimeout(timer);
      if (!stop) { stop = true; exiting.current = cancelMatch(); }
    };
  }, [searching]);

  const search = (m: RoomMode) => { connectFails.current = 0; setError(''); setNotice(''); setPhase({ k: 'search', mode: m, since: Date.now() }); };
  const autoFound = useRef(false);
  useEffect(() => {
    if (!autoFind || autoFound.current || !auth.user || joinCode) return;
    autoFound.current = true;
    sfx.start();
    search(mode);
  }, [autoFind, auth.user, joinCode, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Eşleşilen rakip odaya hiç bağlanmazsa (sekmesini kapattı, vazgeçti) aramaya geri dön
  const matchedWaiting = phase.k === 'room' && phase.info.matched && !started ? phase.info : null;
  const opponentQuit = net?.ended === 'opponent-quit';
  useEffect(() => { if (started) connectFails.current = 0; }, [started]);
  useEffect(() => {
    if (!matchedWaiting) return;
    let done = false;
    const again = (msg: string) => {
      if (done) return;
      done = true;
      setPhase({ k: 'search', mode: matchedWaiting.mode, since: Date.now() });
      setNotice(msg);
    };
    if (opponentQuit) { again('Rakip vazgeçti. Yeni rakip aranıyor…'); return; }
    // Rakip vazgeçtiyse oda kapanmıştır: sürenin dolmasını bekleme
    const check = setInterval(() => { void isRoomClosed(matchedWaiting.code).then((c) => { if (c) again('Rakip vazgeçti. Yeni rakip aranıyor…'); }); }, MATCH_CHECK_MS);
    const t = setTimeout(() => {
      if (++connectFails.current < MATCH_MAX_FAILS) { again('Rakip maça bağlanamadı. Yeni rakip aranıyor…'); return; }
      done = true;
      setPhase({ k: 'menu' });
      setError('Maça bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.');
    }, MATCH_CONNECT_MS);
    return () => { done = true; clearInterval(check); clearTimeout(t); };
  }, [matchedWaiting, opponentQuit]);

  const leave = () => { setPhase({ k: 'menu' }); };
  const goHome = () => { setPhase({ k: 'menu' }); onHome(); };

  if (!auth.enabled) {
    return <div className="duel"><section className="panel"><p>{ROOM_ERROR_TEXT.unavailable}</p><button className="btn ghost" onClick={() => onLocal(roomMode)}>Aynı cihazda oyna</button></section></div>;
  }
  if (!auth.ready) return <div className="duel"><section className="panel duel-wait"><span className="fx-loading">Oturum kontrol ediliyor…</span></section></div>;

  if (!auth.user) {
    return (
      <Scene tone="navy" visual={<SceneArt id="online" />} title={joinCode ? 'Arkadaşınla oyna' : 'Online oyna'} onBack={onBack} testid="scene-online"
        tagline={joinCode ? <>Davet: <b>{joinCode}</b> odası</> : 'Rakip bul ya da arkadaşını davet et.'}
        cta={<>
          <SceneButton testid="online-signin" onClick={() => {
            try { if (joinCode) sessionStorage.setItem(PENDING_KEY, joinCode); else sessionStorage.setItem(PENDING_KEY, `MENU:${roomMode}`); } catch { /* yoksay */ }
            void auth.signIn();
          }}>Giriş yap</SceneButton>
          <SceneButton secondary onClick={() => onLocal(roomMode)}>Aynı cihazda oyna</SceneButton>
        </>}>
        <section className="scene-card">
          <p className="scene-p">Online oyun için giriş yapman gerekiyor (e-posta ya da Google). Giriş yaptıktan sonra bu ekrana geri dönersin{joinCode ? <> ve <b>{joinCode}</b> odasına otomatik girersin</> : null}.</p>
          {auth.error && <p className="err">{auth.error}</p>}
        </section>
      </Scene>
    );
  }

  if (phase.k === 'busy') return <div className="duel"><section className="panel duel-wait" data-testid="online-busy"><span className="fx-loading">{phase.msg}</span></section></div>;

  if (phase.k === 'search') return <SearchingRoom mode={phase.mode} since={phase.since} notice={notice} onCancel={leave} />;

  if (phase.k === 'room') {
    const { session: s, info } = phase;
    if (!started || !net) return <WaitingRoom info={info} net={net} onLeave={leave} />;
    const banner = <NetBanner net={net} onReconnect={() => s.reconnect()} onLeave={goHome} />;
    if (s instanceof OnlineQuizSession) return <QuizPlay key={net.game} session={s} onReplay={() => s.rematch()} onHome={goHome} banner={banner} />;
    if (s instanceof OnlineXoxSession) return <XoxOnlinePlay key={net.game} session={s} onReplay={() => s.rematch()} onHome={goHome} banner={banner} />;
    if (s instanceof OnlineBombaSession) return <BombaOnlinePlay key={net.game} session={s} onReplay={() => s.rematch()} onHome={goHome} banner={banner} />;
    return <DuelPlay key={net.game} session={s} onReplay={() => s.rematch()} onHome={goHome} banner={banner} />;
  }

  return (
    <Scene tone="navy" visual={<SceneArt id="online" />} title="Online oyna" tagline="Rakip bul ya da arkadaşını davet et." onBack={onBack} testid="scene-online"
      cta={<>
        <SceneButton onClick={() => { sfx.start(); search(roomMode); }} testid="online-find">Rakip bul</SceneButton>
        <SceneButton secondary onClick={() => onLocal(roomMode)}>Aynı cihazda oyna</SceneButton>
      </>}>
      {error && <p className="err scene-card" role="alert" data-testid="online-error">{error}</p>}
      {notice && !error && <p className="scene-note" role="status" data-testid="online-notice">{notice}</p>}
      <div className="scene-field">
        <span className="scene-label" id="om-label">Mod seç</span>
        <div className="scene-modes" role="radiogroup" aria-labelledby="om-label">
          {ROOM_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={roomMode === m} className={roomMode === m ? 'on' : ''} onClick={() => setRoomMode(m)} data-testid={`online-mode-${m}`}>
              <ModeIcon id={m} /><b>{ROOM_MODE_TITLE[m]}</b>
            </button>
          ))}
        </div>
      </div>
      <p className="scene-note">{isQuiz(roomMode)
        ? `İkiniz aynı soruyu kendi cihazınızda aynı anda cevaplarsınız; her soru ${QUIZ_GUESS_MS / 1000} saniye. Rastgele maçlar ${QUIZ_DEFAULT_ROUNDS} soru.`
        : roomMode === 'xox'
          ? `Sırayla kare alırsınız; rakibin hangi kareyi seçtiğini ve cevabını anında görürsün. Rastgele maçlar ${DIFFICULTY_LABEL[XOX_MATCH_DEFAULTS.difficulty]} zorlukta, hamle ${XOX_MATCH_DEFAULTS.turnSec} sn, ${XOX_MATCH_DEFAULTS.target} galibiyete.`
          : roomMode === 'bomba'
            ? `Kritere uyan futbolcuları sırayla yazarsınız; her biriniz raunda ${BOMBA_BANK_MS / 1000} saniyeyle başlar, her doğru cevapta +${BOMBA_INC_MS / 1000} sn eklenir. Bomba yanlış yazanda ya da süresi bitende patlar; ilk ${BOMBA_TARGET} puan kazanır.`
          : `Doğruyu ilk yazan puanı alır; ilk ${TARGET_SCORE} puan kazanır.`}</p>
      <section className="scene-card online-friend">
        <h2>Arkadaşınla oyna</h2>
        <JoinCard onJoin={(c) => void enter({ join: c })} />
        {isQuiz(roomMode) && (
          <SceneSeg label="Oda kurarsan soru sayısı" value={rounds} testid={(n) => `online-rounds-${n}`}
            onChange={(n) => { setRounds(n); try { localStorage.setItem(ROUNDS_KEY, String(n)); } catch { /* yoksay */ } }}
            options={QUIZ_ROUND_OPTIONS.map((n) => ({ v: n, l: `${n} soru` }))} />
        )}
        {roomMode === 'xox' && (
          <>
            <SceneSeg label="Oda kurarsan zorluk" value={xoxSet.difficulty} testid={(v) => `online-xox-diff-${v}`} onChange={(difficulty: Difficulty) => changeXox({ difficulty })}
              options={(['easy', 'normal', 'hard'] as Difficulty[]).map((v) => ({ v, l: DIFFICULTY_LABEL[v] }))} />
            <SceneSeg label="Hamle süresi" value={xoxSet.turnSec} testid={(v) => `online-xox-sec-${v}`} onChange={(turnSec: number) => changeXox({ turnSec })}
              options={XOX_ONLINE_SECS.map((v) => ({ v: v as number, l: `${v} sn` }))} />
            <SceneSeg label="Maç" value={xoxSet.target} testid={(v) => `online-xox-target-${v}`} onChange={(target: number) => changeXox({ target })}
              options={XOX_ONLINE_TARGETS.map((v) => ({ v: v as number, l: v === 1 ? 'Tek oyun' : `${v} galibiyet` }))} />
          </>
        )}
        <button type="button" className="scene-dashed" onClick={() => { sfx.start(); void enter({ create: roomMode }); }} data-testid="online-create">Yeni oda kur, kodu paylaş</button>
      </section>
      <p className="scene-signed"><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="8" /><path d="M6.5 10.5l2.2 2.2 4.8-5" /></svg><b>{auth.user.name}</b> olarak giriş yaptın · Rakibin bu adı görür.</p>
    </Scene>
  );
}

function JoinCard({ onJoin }: { onJoin: (code: string) => void }) {
  const [v, setV] = useState('');
  const code = normalizeRoomCode(v);
  const bad = v.replace(/[\s-]/g, '').length >= ROOM_CODE_LEN && !code;
  return (
    <form className="join-row" onSubmit={(e) => { e.preventDefault(); if (code) onJoin(code); }}>
      <label htmlFor="room-code" className="sr-only">Arkadaşının verdiği {ROOM_CODE_LEN} haneli kod</label>
      <input id="room-code" className="online-code-input" value={v} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        placeholder={`${ROOM_CODE_LEN} haneli kod`} onChange={(e) => setV(e.target.value.toUpperCase())} data-testid="online-code" />
      <button className="join-btn" type="submit" disabled={!code} data-testid="online-join">Katıl</button>
      {bad && <p className="err">Kod {ROOM_CODE_LEN} karakter olmalı; harf ve 2–9 arası rakamlar (I, O, 0, 1 kullanılmaz).</p>}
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
    const text = isQuiz(info.mode)
      ? `FutbolIQ'da Yakın Olan Kazanır maçına gel! Oda kodu: ${info.code}`
      : info.mode === 'xox' ? `futbolik'te Futbol X-O-X maçına gel! Oda kodu: ${info.code}`
      : info.mode === 'bomba' ? `futbolik'te Saatli Bomba maçına gel! Oda kodu: ${info.code}`
      : `FutbolIQ'da ${ROOM_MODE_TITLE[info.mode]} düellosuna gel! Oda kodu: ${info.code}`;
    if (navigator.share) { try { await navigator.share({ title: isQuiz(info.mode) ? 'FutbolIQ maç daveti' : 'FutbolIQ düello', text, url: link }); return; } catch { /* iptal */ } }
    await copy(`${text}\n${link}`, 'Davet');
  };
  const link0 = net?.link ?? 'connecting';
  const ended = net?.ended;
  return (
    <div className="duel online-lobby">
      <section className="panel online-room" data-testid="online-room">
        <p className="kicker" data-testid="online-room-mode">{ROOM_MODE_TITLE[info.mode]} · {info.matched ? 'Rakip bulundu' : info.role === 'host' ? 'Odanı kurdun' : 'Odaya girdin'}</p>
        {info.matched ? (
          <h1 data-testid="online-matched">{(info.role === 'host' ? info.guestName : info.hostName) || 'Rakibin'} ile maç</h1>
        ) : info.role === 'host' ? (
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
            : info.matched ? <span className="fx-loading">Rakibin bağlanıyor, maç birazdan başlıyor…</span>
            : info.role === 'host' ? <span className="fx-loading">Arkadaşının katılması bekleniyor…</span>
            : <span className="fx-loading">{info.hostName} bekleniyor…</span>}
        </p>
        {!info.matched && <p className="hint center">Arkadaşın da giriş yapmış olmalı. Oda 6 saat açık kalır.</p>}
        <p className="center"><button className="btn ghost" onClick={onLeave} data-testid="online-leave">{info.matched ? 'Vazgeç' : 'Odayı kapat'}</button></p>
      </section>
    </div>
  );
}

function SearchingRoom({ mode, since, notice, onCancel }: { mode: RoomMode; since: number; notice: string; onCancel: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const sec = Math.max(0, Math.floor((now - since) / 1000));
  const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  return (
    <div className="duel online-lobby">
      <section className="panel online-room online-search" data-testid="online-search">
        <p className="kicker">{ROOM_MODE_TITLE[mode]} · Rakip bul</p>
        <h1><span className="fx-loading">Rakip aranıyor…</span></h1>
        <p className="online-search-clock" aria-label={`${sec} saniyedir aranıyor`}>{clock}</p>
        {notice && <p className="hint center" role="status">{notice}</p>}
        <p className="hint center">Aynı modu seçen biri gelince maç kendiliğinden başlar. Bu ekranda kal.</p>
        <p className="center"><button className="btn ghost" onClick={onCancel} data-testid="online-cancel">Vazgeç</button></p>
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
    // Maç sürerken biten durumlarda sonuç hükmendir (kazanan/kaybeden maç sonu ekranında da yazar)
    const f = net.byForfeit;
    const msg = net.ended === 'opponent-quit' ? (f ? `${oppName} oyundan çıktı. Maçı hükmen sen kazandın.` : `${oppName} odadan çıktı.`)
      : net.ended === 'opponent-left' ? `${oppName} ${RECONNECT_MS / 1000} saniye içinde geri dönmedi.${f ? ' Maçı hükmen sen kazandın.' : ''}`
      : net.ended === 'lost' ? `Bağlantın ${RECONNECT_MS / 1000} saniye içinde geri gelmedi.${f ? ' Maçı hükmen kaybettin.' : ''}`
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
        <p><span className="fx-loading">Bağlantın koptu, yeniden bağlanılıyor…</span> Oyun duraklatıldı; {RECONNECT_MS / 1000} saniye içinde dönmezsen maçı kaybedersin.</p>
        <button className="btn ghost sm" onClick={onReconnect}>Yeniden bağlan</button>
      </div>
    );
  }
  if (net.pausedSince !== null) {
    const left = Math.max(0, Math.ceil((RECONNECT_MS - (now - net.pausedSince)) / 1000));
    return (
      <div className="net-banner" role="alert" data-testid="net-paused">
        <p><b>{oppName}</b> bağlantısı koptu. Oyun duraklatıldı; geri dönmesi bekleniyor ({left} sn). Dönmezse maçı sen kazanırsın.</p>
      </div>
    );
  }
  return null;
}

function useNetOf(session: RoomSession | null): NetState | null {
  const [n, setN] = useState<NetState | null>(session ? session.getNet() : null);
  useEffect(() => { setN(session ? session.getNet() : null); return session ? session.subscribeNet(setN) : undefined; }, [session]);
  return n;
}

function useHasState(session: RoomSession | null): boolean {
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
