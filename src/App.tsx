import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trackAch } from './lib/achievements';
import type { GameSettings, Question, RoundResult, GameRecord } from './types';
import { CATEGORIES, DIFFICULTIES } from './types';
import { loadQuestions, loadHistory, addHistory, clearHistory } from './data/repository';
import { pickQuestions, scoreRound, totals } from './lib/game';
import { StartScreen } from './components/StartScreen';
import { PlayScreen, type Phase } from './components/PlayScreen';
import { EndScreen } from './components/EndScreen';
import { Scoreboard, ConfirmDialog, SoundToggle } from './components/common';
import { AuthDialog } from './components/AuthDialog';
import { ProfileSetup } from './components/ProfileSetup';
import { NicknameDialog } from './components/NicknameDialog';
import { Onboarding } from './components/Onboarding';
import { accountOnboarding, hasStoredSession, rememberAccountSeen, shouldShowOnboarding } from './lib/onboarding';
import { DailyJokerDialog } from './components/Jokers';
import { RewardToasts, Shop } from './components/Shop';
import { AchievementToasts } from './components/Achievements';
import { AppHeader, HomeScreen, ProfileScreen, TabBar, type Tab } from './components/Home';
import { SceneContext } from './components/Scene';
import type { ModeId } from './components/ModeArt';
import { useEconomy } from './contexts/EconomyContext';
import { useAuth } from './contexts/AuthContext';
import { installTapSounds, sfx } from './lib/fx';
import { DailyScreen, ShareCard } from './components/Daily';
import { HigherLower } from './components/HigherLower';
import { Mystery } from './components/Mystery';
import { Duel } from './components/Duel';
import { takeOnlineIntent } from './components/OnlineDuel';
import { supabaseEnabled } from './lib/supabase';
import { CareerPath } from './components/CareerPath';
import { Crossword } from './components/Crossword';
import { Tabu } from './components/Tabu';
import { Xox } from './components/Xox';
import { Bomba } from './components/Bomba';
import { MODE_TITLE, type DuelMode } from './lib/duel/engine';
import { DEFAULT_QUESTIONS } from './data/questions';
import { loadDaily, saveDaily, type DailyRecord } from './data/dailyStore';
import { dailyQuestions, istanbulDateKey } from './lib/daily';
import { LegalModal, legalDocFromUrl, type LegalDoc } from './components/Legal';

type Screen = Tab | 'yakin' | 'play' | 'end' | 'daily' | 'hl' | 'gf' | 'duel' | 'kp' | 'cw' | 'tabu' | 'xox' | 'bomba';
const TAB_SCREENS: Screen[] = ['home', 'shop', 'profile'];

/** Oyun ekranlarının ince üst çubuğundaki başlık */
const SCREEN_TITLE: Partial<Record<Screen, string>> = {
  yakin: 'Yakın Olan Kazanır', play: 'Yakın Olan Kazanır', end: 'Oyun sonu', daily: 'Günün Meydan Okuması',
  hl: 'Hangisi Daha Fazla?', gf: 'Gizemli Futbolcu', kp: 'Kariyer Yolu', cw: 'Çengel Bulmaca', tabu: 'Futbol Tabu', xox: 'Futbol X-O-X', bomba: 'Saatli Bomba', duel: 'Düello',
};

interface Game {
  settings: GameSettings; questions: Question[]; index: number; phase: Phase; pending: number | null; results: RoundResult[];
  mode: 'classic' | 'daily';
  /** Günlük modda soruların ait olduğu İstanbul günü (oyun gece yarısını geçse bile bu güne kaydedilir). */
  dailyKey?: string;
}

/** İstanbul gününü takip eder; gece 00.00'da (TSİ) kendiliğinden değişir. */
function useIstanbulDay(): string {
  const [key, setKey] = useState(() => istanbulDateKey());
  useEffect(() => { const t = setInterval(() => setKey(istanbulDateKey()), 1000); return () => clearInterval(t); }, []);
  return key;
}

const DEFAULT_SETTINGS: GameSettings = { names: ['Oyuncu 1', 'Oyuncu 2'], rounds: 5, categories: [...CATEGORIES], difficulties: [...DIFFICULTIES] };

function loadSettings(): GameSettings {
  try { const s = JSON.parse(localStorage.getItem('fsg.settings.v1') || 'null'); if (s && Array.isArray(s.names)) return { ...DEFAULT_SETTINGS, ...s }; } catch { /* yoksay */ }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [bank] = useState<Question[]>(loadQuestions);
  const [history, setHistory] = useState<GameRecord[]>(loadHistory);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  // Davet bağlantısı (?oda=KOD) ya da Google girişinden dönüş: doğrudan çevrimiçi düelloya git
  const [onlineIntent, setOnlineIntent] = useState(() => (supabaseEnabled ? takeOnlineIntent() : null));
  const [screen, setScreen] = useState<Screen>(onlineIntent ? 'duel' : 'home');
  // Oyun modları tanıtımı. Giriş yapmamışsa: yeni kurulumda. Cihazda oturum varsa karar hesaptan gelir (aşağıda).
  // Davet bağlantısıyla gelene doğrudan oyunu açarız.
  // Mağaza listelemeleri için paylaşılabilir yasal metin bağlantısı: ?yasal=gizlilik | kosullar | kvkk | iletisim
  const [legalLink, setLegalLink] = useState<LegalDoc | null>(legalDocFromUrl);
  const [onboarding, setOnboarding] = useState(() => !onlineIntent && !legalDocFromUrl() && !(supabaseEnabled && hasStoredSession()) && shouldShowOnboarding());
  const [game, setGame] = useState<Game | null>(null);
  const [quitOpen, setQuitOpen] = useState(false);
  const [hlActive, setHlActive] = useState(false);
  const [gfActive, setGfActive] = useState(false);
  const [duelMode, setDuelMode] = useState<DuelMode>('teams');
  const [duelActive, setDuelActive] = useState(false);
  /** Çevrimiçi maç sürüyor: çıkış hükmen yenilgi */
  const [onlineLive, setOnlineLive] = useState(false);
  const onDuelActive = useCallback((a: boolean, live?: boolean) => { setDuelActive(a); setOnlineLive(a && !!live); }, []);
  const [kpActive, setKpActive] = useState(false);
  const [cwActive, setCwActive] = useState(false);
  const [tabuActive, setTabuActive] = useState(false);
  const [xoxActive, setXoxActive] = useState(false);
  const onXoxActive = useCallback((a: boolean, live?: boolean) => { setXoxActive(a); setOnlineLive(a && !!live); }, []);
  const [bombaActive, setBombaActive] = useState(false);
  const onBombaActive = useCallback((a: boolean, live?: boolean) => { setBombaActive(a); setOnlineLive(a && !!live); }, []);
  const [daily, setDaily] = useState<DailyRecord[]>(loadDaily);
  /** Ekranda kaç sahne/alt sayfa var (varsa ince oyun çubuğu gizlenir; geri düğmesi sahnede) */
  const [scenes, setScenes] = useState(0);
  const register = useCallback((d: 1 | -1) => setScenes((n) => Math.max(0, n + d)), []);
  const goHome = useCallback(() => setScreen('home'), []);
  const sceneApi = useMemo(() => ({ goHome, register }), [goHome, register]);
  const [lastDaily, setLastDaily] = useState<DailyRecord | null>(null);
  const today = useIstanbulDay();
  const auth = useAuth();
  const economy = useEconomy();
  // Günün soruları herkes için aynı olsun diye kullanıcının düzenlediği banka değil, yerleşik banka kullanılır.
  const todayQuestions = useMemo(() => dailyQuestions(today, DEFAULT_QUESTIONS), [today]);

  useEffect(() => { window.scrollTo({ top: 0 }); }, [screen, game?.index, game?.phase]);
  useEffect(() => installTapSounds(), []);
  // Davet/giriş isteği yalnızca bir kez kullanılır: düello ekranından çıkınca unutulur
  useEffect(() => { if (screen !== 'duel' && onlineIntent) setOnlineIntent(null); }, [screen, onlineIntent]);

  const start = useCallback((s: GameSettings) => {
    setSettings(s);
    try { localStorage.setItem('fsg.settings.v1', JSON.stringify(s)); } catch { /* yoksay */ }
    // Her yeni oyun sıfırdan kurulur: önceki oyunun sonuçları taşınmaz.
    setGame({ settings: s, questions: pickQuestions(bank, s), index: 0, phase: 'guess0', pending: null, results: [], mode: 'classic' });
    sfx.start();
    setScreen('play');
  }, [bank]);

  const startDaily = (names: [string, string]) => {
    const s: GameSettings = { ...settings, names };
    setSettings(s);
    try { localStorage.setItem('fsg.settings.v1', JSON.stringify(s)); } catch { /* yoksay */ }
    setLastDaily(null);
    setGame({ settings: { ...s, rounds: todayQuestions.length }, questions: todayQuestions, index: 0, phase: 'guess0', pending: null, results: [], mode: 'daily', dailyKey: today });
    sfx.start();
    setScreen('play');
  };

  const onGuess = (p: 0 | 1, v: number) => setGame((g) => {
    if (!g) return g;
    if (p === 0) return { ...g, pending: v, phase: 'handoff' };
    const r = scoreRound(g.index + 1, g.questions[g.index], g.pending as number, v);
    return { ...g, pending: null, phase: 'reveal', results: [...g.results, r] };
  });

  const onNext = () => {
    if (!game) return;
    if (game.index + 1 >= game.questions.length) {
      const sc = totals(game.results);
      const winner = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
      const rec: GameRecord = { id: String(Date.now()), date: new Date().toISOString(), names: game.settings.names, scores: sc, rounds: game.results.length, winner, mode: game.mode };
      setHistory(addHistory(rec));
      // Aynı cihazda iki kişilik oyun: kimin kazandığı cihaza göre belli değil, bitirme ödülü
      economy.award('local');
      trackAch({ k: 'local', mode: game.mode === 'daily' ? 'daily' : 'yakin', daily: game.mode === 'daily' ? game.dailyKey : undefined });
      if (game.mode === 'daily' && game.dailyKey) {
        const already = loadDaily().find((r) => r.date === game.dailyKey);
        const drec: DailyRecord = { date: game.dailyKey, names: game.settings.names, scores: sc, winner, marks: game.results.map((r) => r.points), completedAt: new Date().toISOString() };
        setDaily(saveDaily(drec));
        setLastDaily(already ? null : drec);
      }
      setScreen('end');
    } else setGame({ ...game, index: game.index + 1, phase: 'guess0' });
  };

  const scores = game ? totals(game.results) : [0, 0] as [number, number];
  const inGame = screen === 'play' && game;
  const playing = !!inGame || (screen === 'hl' && hlActive) || (screen === 'gf' && gfActive) || (screen === 'duel' && duelActive) || (screen === 'kp' && kpActive) || (screen === 'cw' && cwActive) || (screen === 'tabu' && tabuActive) || (screen === 'xox' && xoxActive) || (screen === 'bomba' && bombaActive);

  // Hesap başına bir kez: giriş yapan (ya da açılışta oturumu olan) hesap tanıtımı görmediyse göster.
  // Oyun sürerken araya girmez; her hesap için bu sayfada bir kez karar verilir.
  const introChecked = useRef<string | null>(null);
  const introDeferred = useRef(supabaseEnabled && hasStoredSession());
  const uid = auth.user?.id ?? null;
  useEffect(() => {
    if (onlineIntent || playing || onboarding) return;
    if (!uid) {
      // Açılışta kayıtlı oturum vardı ama geçersiz çıktı: misafir kuralı (yeni kurulumda göster)
      if (auth.ready && introChecked.current === null && introDeferred.current) {
        introChecked.current = '';
        if (shouldShowOnboarding()) setOnboarding(true);
      }
      return;
    }
    if (auth.introSeen === null || introChecked.current === uid) return;
    introChecked.current = uid;
    const d = accountOnboarding(uid, auth.introSeen, auth.user?.createdAt);
    if (d === 'show') setOnboarding(true);
    else {
      // Hesap tanıtımı gördü: bu cihaz da gördü sayılır (çıkış yapınca misafir olarak yeniden çıkmasın)
      rememberAccountSeen(uid);
      if (d === 'mark') void auth.markIntroSeen();
    }
  }, [uid, auth.ready, auth.introSeen, auth.user?.createdAt, auth.markIntroSeen, onlineIntent, playing, onboarding]);
  const isTab = TAB_SCREENS.includes(screen);
  const tab: Tab = isTab ? (screen as Tab) : 'home';
  const back = () => { if (playing) { setQuitOpen(true); return; } setScreen('home'); };
  const openMode = (id: ModeId) => {
    if (id === 'teams' || id === 'teamNat') { setOnlineIntent(null); setDuelMode(id); setScreen('duel'); return; }
    if (id === 'online') { setOnlineIntent({ code: null, mode: 'yakin' }); setScreen('duel'); return; }
    setScreen(id);
  };

  return (
    <SceneContext.Provider value={sceneApi}>
    <div className={`app${isTab ? ' has-tabs' : ''}`}>
      {isTab && <AppHeader tab={tab} onTab={setScreen} />}
      {!isTab && (playing || scenes === 0) && (
        <header className="gamebar">
          <button type="button" className="gamebar-back" onClick={back} aria-label={playing ? 'Oyundan çık' : 'Geri'} data-testid={playing ? 'quit-game' : 'gamebar-back'}>
            {playing
              ? <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 5l10 10M15 5L5 15" /></svg>
              : <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 4l-6 6 6 6" /></svg>}
          </button>
          <b className="gamebar-title">{screen === 'duel' ? (onlineIntent ? 'Online' : MODE_TITLE[duelMode]) : SCREEN_TITLE[screen]}</b>
          <SoundToggle />
        </header>
      )}

      {inGame && game && game.questions[game.index] && (
        <div className="sb-wrap"><Scoreboard names={game.settings.names} scores={scores} round={game.index + 1} total={game.questions.length} /></div>
      )}

      <main className="screen" key={screen}>
        {screen === 'home' && <HomeScreen onOpen={openMode} onDaily={() => setScreen('daily')} dailyDone={daily.some((r) => r.date === today)} online={supabaseEnabled} />}
        {screen === 'profile' && <ProfileScreen history={history} onClearHistory={() => { clearHistory(); setHistory([]); }} />}
        {screen === 'yakin' && <StartScreen bank={bank} initial={settings} onStart={start}
          onOnline={supabaseEnabled ? () => { setOnlineIntent({ code: null, mode: 'yakin' }); setScreen('duel'); } : undefined} />}
        {screen === 'duel' && <Duel key={duelMode + (onlineIntent?.mode || '')} mode={duelMode} roomMode={onlineIntent?.mode} defaultNames={settings.names} startOnline={!!onlineIntent} joinCode={onlineIntent?.code} onActiveChange={onDuelActive} onHome={() => setScreen('home')} />}
        {screen === 'kp' && <CareerPath onActiveChange={setKpActive} />}
        {screen === 'cw' && <Crossword onActiveChange={setCwActive} />}
        {screen === 'tabu' && <Tabu onActiveChange={setTabuActive} />}
        {screen === 'xox' && <Xox onActiveChange={onXoxActive} onHome={() => setScreen('home')} />}
        {screen === 'bomba' && <Bomba onActiveChange={onBombaActive} onHome={() => setScreen('home')} />}
        {screen === 'gf' && <Mystery defaultName={settings.names[0]} onActiveChange={setGfActive} />}
        {screen === 'hl' && <HigherLower defaultName={settings.names[0]} onActiveChange={setHlActive} />}
        {screen === 'daily' && <DailyScreen today={today} questions={todayQuestions} records={daily} initialNames={settings.names} onStart={startDaily} />}
        {inGame && game && game.questions[game.index] && (
          <PlayScreen key={game.index} q={game.questions[game.index]} round={game.index + 1} total={game.questions.length} names={game.settings.names}
            phase={game.phase} result={game.phase === 'reveal' ? game.results[game.results.length - 1] : null}
            onGuess={onGuess} onReady={() => setGame((g) => (g ? { ...g, phase: 'guess1' } : g))} onNext={onNext} />
        )}
        {screen === 'end' && game && game.mode === 'classic' && <EndScreen names={game.settings.names} results={game.results} onReplay={() => start(game.settings)} onNewSetup={() => { setGame(null); setScreen('yakin'); }} />}
        {screen === 'end' && game && game.mode === 'daily' && (
          <>
            {lastDaily ? <ShareCard rec={lastDaily} /> : <p className="notice">Bu günün resmî sonucu daha önce kaydedilmişti; bu oyun günlük tabloya eklenmedi.</p>}
            <EndScreen names={game.settings.names} results={game.results} daily
              onReplay={() => { setGame(null); setScreen('daily'); }} onNewSetup={() => { setGame(null); setScreen('home'); }} />
          </>
        )}
        {screen === 'shop' && <Shop />}
      </main>

      {isTab && <TabBar tab={tab} onTab={setScreen} />}

      <ConfirmDialog open={quitOpen} title="Oyundan çıkılsın mı?" body={screen === 'cw' ? 'İlerlemen kaydedildi; bu bulmacaya kaldığın yerden devam edebilirsin.' : (screen === 'duel' || screen === 'xox' || screen === 'bomba') && onlineLive ? 'Maçtan çıkarsan maçı hükmen kaybedersin; rakibin kazanır.' : screen === 'hl' ? 'Oyun burada biter; ulaştığın seri kaydedilir.' : screen === 'tabu' || screen === 'xox' || screen === 'bomba' ? 'Oyun yarıda kalır; skorlar kaydedilmez.' : screen === 'gf' || screen === 'duel' || screen === 'kp' ? 'Bu oyun yarıda kalır; skor kaydedilmez.' : 'Bu oyunun skoru kaydedilmeyecek.'} confirmLabel="Oyundan çık" danger
        onCancel={() => setQuitOpen(false)} onConfirm={() => { setQuitOpen(false); setGame(null); setHlActive(false); setGfActive(false); setDuelActive(false); setKpActive(false); setCwActive(false); setTabuActive(false); setXoxActive(false); setBombaActive(false); setScreen('home'); }} />
      <AuthDialog />
      <RewardToasts />
      <AchievementToasts />
      {/* Oyun sürerken karşılama penceresi araya girmesin; oyun bitince açılır */}
      <ProfileSetup hidden={playing || onboarding} />
      <NicknameDialog hidden={playing || onboarding} />
      {/* Günlük joker: oyun sürerken ya da giriş/profil penceresi açıkken araya girmez */}
      <DailyJokerDialog blocked={playing || onboarding || !!auth.dialog || !!auth.profileDialog || quitOpen} />
      {onboarding && <Onboarding online={supabaseEnabled} uid={uid} onDone={() => { if (uid) void auth.markIntroSeen(); setOnboarding(false); setScreen('home'); }} />}
      {legalLink && <LegalModal doc={legalLink} onClose={() => {
        setLegalLink(null);
        try { const u = new URL(window.location.href); u.searchParams.delete('yasal'); window.history.replaceState(null, '', u.toString()); } catch { /* yoksay */ }
      }} />}
    </div>
    </SceneContext.Provider>
  );
}
