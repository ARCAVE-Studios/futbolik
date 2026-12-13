import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameSettings, Question, RoundResult, GameRecord } from './types';
import { CATEGORIES, DIFFICULTIES } from './types';
import { loadQuestions, saveQuestions, resetQuestions, loadHistory, addHistory, clearHistory } from './data/repository';
import { pickQuestions, scoreRound, totals } from './lib/game';
import { StartScreen } from './components/StartScreen';
import { PlayScreen, type Phase } from './components/PlayScreen';
import { EndScreen } from './components/EndScreen';
import { Admin } from './components/Admin';
import { Scoreboard, ConfirmDialog, SoundToggle } from './components/common';
import { AccountButton } from './components/Account';
import { AuthDialog } from './components/AuthDialog';
import { ProfileSetup } from './components/ProfileSetup';
import { DailyJokerDialog, JokerChip } from './components/Jokers';
import { CurrencyChip, RewardToasts, Shop } from './components/Shop';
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
import type { DuelMode } from './lib/duel/engine';
import { DEFAULT_QUESTIONS } from './data/questions';
import { loadDaily, saveDaily, type DailyRecord } from './data/dailyStore';
import { dailyQuestions, istanbulDateKey } from './lib/daily';

type Screen = 'start' | 'play' | 'end' | 'admin' | 'daily' | 'hl' | 'gf' | 'duel' | 'kp' | 'cw' | 'shop';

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
  const [bank, setBank] = useState<Question[]>(loadQuestions);
  const [history, setHistory] = useState<GameRecord[]>(loadHistory);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  // Davet bağlantısı (?oda=KOD) ya da Google girişinden dönüş: doğrudan çevrimiçi düelloya git
  const [onlineIntent, setOnlineIntent] = useState(() => (supabaseEnabled ? takeOnlineIntent() : null));
  const [screen, setScreen] = useState<Screen>(onlineIntent ? 'duel' : 'start');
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
  const [daily, setDaily] = useState<DailyRecord[]>(loadDaily);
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
      if (game.mode === 'daily' && game.dailyKey) {
        const already = loadDaily().find((r) => r.date === game.dailyKey);
        const drec: DailyRecord = { date: game.dailyKey, names: game.settings.names, scores: sc, winner, marks: game.results.map((r) => r.points), completedAt: new Date().toISOString() };
        setDaily(saveDaily(drec));
        setLastDaily(already ? null : drec);
      }
      setScreen('end');
    } else setGame({ ...game, index: game.index + 1, phase: 'guess0' });
  };

  const updateBank = (qs: Question[], removed: string[] = []) => { setBank(qs); saveQuestions(qs, removed); };

  const scores = game ? totals(game.results) : [0, 0] as [number, number];
  const inGame = screen === 'play' && game;
  const playing = !!inGame || (screen === 'hl' && hlActive) || (screen === 'gf' && gfActive) || (screen === 'duel' && duelActive) || (screen === 'kp' && kpActive) || (screen === 'cw' && cwActive);
  const navTo = (s: Screen) => { if (playing) { setQuitOpen(true); return; } setScreen(s); };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => navTo('start')} aria-label="Ana ekran">
          <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#f8fafc" /><path d="M16 9l6 4.5-2.3 7h-7.4L10 13.5z" fill="#0b1220" /></svg>
          <span>Yakın Olan Kazanır</span>
        </button>
        <nav>
          {!playing && <CurrencyChip on={screen === 'shop'} onOpen={() => setScreen(screen === 'shop' ? 'start' : 'shop')} />}
          {!playing && <JokerChip />}
          <AccountButton />
          <SoundToggle />
          {playing ? <button className="btn ghost sm" onClick={() => setQuitOpen(true)}>Oyundan çık</button>
            : <>
              <button className={`btn ghost sm hl-btn${screen === 'cw' ? ' on' : ''}`} onClick={() => setScreen('cw')} aria-label="Çengel Bulmaca" data-testid="nav-cw"><span className="long">Çengel Bulmaca</span><span className="short">Bulmaca</span></button>
              <button className={`btn ghost sm hl-btn${screen === 'kp' ? ' on' : ''}`} onClick={() => setScreen('kp')} aria-label="Kariyer Yolu" data-testid="nav-kp"><span className="long">Kariyer Yolu</span><span className="short">Kariyer</span></button>
              <button className={`btn ghost sm hl-btn${screen === 'gf' ? ' on' : ''}`} onClick={() => setScreen('gf')} aria-label="Gizemli Futbolcu" data-testid="nav-gf"><span className="long">Gizemli Futbolcu</span><span className="short">Gizemli</span></button>
              <button className={`btn ghost sm hl-btn${screen === 'hl' ? ' on' : ''}`} onClick={() => setScreen('hl')} aria-label="Hangisi Daha Fazla?"><span className="long">Hangisi Daha Fazla?</span><span className="short">Hangisi?</span></button>
              <button className={`btn ghost sm daily-btn${screen === 'daily' ? ' on' : ''}`} onClick={() => setScreen('daily')} aria-label="Günün Meydan Okuması"><span className="long">Günün Meydan Okuması</span><span className="short">Günlük</span></button>
              <button className={`btn ghost sm${screen === 'admin' ? ' on' : ''}`} onClick={() => setScreen(screen === 'admin' ? 'start' : 'admin')}>{screen === 'admin' ? 'Oyuna dön' : 'Soru bankası'}</button>
            </>}
        </nav>
      </header>

      {inGame && game && game.questions[game.index] && (
        <div className="sb-wrap"><Scoreboard names={game.settings.names} scores={scores} round={game.index + 1} total={game.questions.length} /></div>
      )}

      <main className="screen" key={screen}>
        {screen === 'start' && <StartScreen bank={bank} initial={settings} history={history} onStart={start} onClearHistory={() => { clearHistory(); setHistory([]); }}
          onDaily={() => setScreen('daily')} dailyDone={daily.some((r) => r.date === today)} onHL={() => setScreen('hl')} onGF={() => setScreen('gf')} onKP={() => setScreen('kp')} onCW={() => setScreen('cw')} onDuel={(m) => { setDuelMode(m); setScreen('duel'); }}
          onOnline={supabaseEnabled ? () => { setOnlineIntent({ code: null, mode: 'yakin' }); setScreen('duel'); } : undefined} />}
        {screen === 'duel' && <Duel key={duelMode + (onlineIntent?.mode || '')} mode={duelMode} roomMode={onlineIntent?.mode} defaultNames={settings.names} startOnline={!!onlineIntent} joinCode={onlineIntent?.code} onActiveChange={onDuelActive} onHome={() => setScreen('start')} />}
        {screen === 'kp' && <CareerPath onActiveChange={setKpActive} />}
        {screen === 'cw' && <Crossword onActiveChange={setCwActive} />}
        {screen === 'gf' && <Mystery defaultName={settings.names[0]} onActiveChange={setGfActive} />}
        {screen === 'hl' && <HigherLower defaultName={settings.names[0]} onActiveChange={setHlActive} />}
        {screen === 'daily' && <DailyScreen today={today} questions={todayQuestions} records={daily} initialNames={settings.names} onStart={startDaily} />}
        {inGame && game && game.questions[game.index] && (
          <PlayScreen key={game.index} q={game.questions[game.index]} round={game.index + 1} total={game.questions.length} names={game.settings.names}
            phase={game.phase} result={game.phase === 'reveal' ? game.results[game.results.length - 1] : null}
            onGuess={onGuess} onReady={() => setGame((g) => (g ? { ...g, phase: 'guess1' } : g))} onNext={onNext} />
        )}
        {screen === 'end' && game && game.mode === 'classic' && <EndScreen names={game.settings.names} results={game.results} onReplay={() => start(game.settings)} onNewSetup={() => { setGame(null); setScreen('start'); }} />}
        {screen === 'end' && game && game.mode === 'daily' && (
          <>
            {lastDaily ? <ShareCard rec={lastDaily} /> : <p className="notice">Bu günün resmî sonucu daha önce kaydedilmişti; bu oyun günlük tabloya eklenmedi.</p>}
            <EndScreen names={game.settings.names} results={game.results} daily
              onReplay={() => { setGame(null); setScreen('daily'); }} onNewSetup={() => { setGame(null); setScreen('start'); }} />
          </>
        )}
        {screen === 'shop' && <Shop />}
        {screen === 'admin' && <Admin bank={bank} onChange={updateBank} onReset={() => setBank(resetQuestions())} />}
      </main>

      <footer className="foot">
        Veriler bağlantısı verilen kaynaklardan elle derlenmiştir; canlı veri bağlantısı yoktur. Her cevabın geçerlilik tarihi sonuç ekranında yazar.
      </footer>

      <ConfirmDialog open={quitOpen} title="Oyundan çıkılsın mı?" body={screen === 'cw' ? 'İlerlemen kaydedildi; bu bulmacaya kaldığın yerden devam edebilirsin.' : screen === 'duel' && onlineLive ? 'Maçtan çıkarsan maçı hükmen kaybedersin; rakibin kazanır.' : screen === 'hl' ? 'Oyun burada biter; ulaştığın seri kaydedilir.' : screen === 'gf' || screen === 'duel' || screen === 'kp' ? 'Bu oyun yarıda kalır; skor kaydedilmez.' : 'Bu oyunun skoru kaydedilmeyecek.'} confirmLabel="Oyundan çık" danger
        onCancel={() => setQuitOpen(false)} onConfirm={() => { setQuitOpen(false); setGame(null); setHlActive(false); setGfActive(false); setDuelActive(false); setKpActive(false); setCwActive(false); setScreen('start'); }} />
      <AuthDialog />
      <RewardToasts />
      {/* Oyun sürerken karşılama penceresi araya girmesin; oyun bitince açılır */}
      <ProfileSetup hidden={playing} />
      {/* Günlük joker: oyun sürerken ya da giriş/profil penceresi açıkken araya girmez */}
      <DailyJokerDialog blocked={playing || !!auth.dialog || !!auth.profileDialog || quitOpen} />
    </div>
  );
}
