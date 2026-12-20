/**
 * Futbol Tabu: arkadaşlarla yan yana, aynı telefonda oynanan anlatma oyunu.
 * Anlatıcı telefonu tutar, takım arkadaşları tahmin eder; rakip takımdan biri yasak kelimeleri kontrol eder.
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca metin.
 */
import { trackAch } from '../lib/achievements';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Scene, SceneButton, SceneSeg, SceneStats, SceneSteps } from './Scene';
import { SceneArt } from './ModeArt';
import { useEconomy } from '../contexts/EconomyContext';
import { confettiParty, pulseClass, sfx } from '../lib/fx';
import { TABU_CARDS, TABU_CATEGORY_LABEL, type TabuCard } from '../data/tabu';
import { DEFAULT_TEAM_NAMES, addGame, loadTabu, markSeen, saveTabu, type TabuStore } from '../data/tabuStore';
import {
  TEAM_COLORS, act, buildDeck, currentCard, currentTeam, currentTurn, fixPlay, leaders, newGame, nextTurn, passesLeft,
  scores, shownCards, startTurn, teamStats, timeUp, totalTurns, turnPoints, undo,
  type TabuGame, type TabuOutcome, type TabuSettings,
} from '../lib/tabu';

const BY_ID = new Map<string, TabuCard>(TABU_CARDS.map((c) => [c.id, c]));
const OUTCOME_LABEL: Record<TabuOutcome, string> = { correct: 'Doğru', pass: 'Pas', taboo: 'Tabu' };

export function Tabu({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  const [store, setStore] = useState<TabuStore>(loadTabu);
  const [game, setGame] = useState<TabuGame | null>(null);
  const economy = useEconomy();
  const recorded = useRef(false);

  const active = !!game && game.phase !== 'end';
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [game?.phase, game?.turns.length]);

  const update = (s: TabuStore) => setStore(saveTabu(s));

  const start = (settings: TabuSettings) => {
    const s = { ...store, settings };
    update(s);
    recorded.current = false;
    setGame(newGame(settings, buildDeck(TABU_CARDS, s.seen)));
    sfx.start();
  };

  // Tur bitince görülen kartlar kaydedilir; oyun bitince sonuç + ödül (bir kez)
  useEffect(() => {
    if (!game || (game.phase !== 'summary' && game.phase !== 'end')) return;
    const ending = game.phase === 'end' && !recorded.current;
    if (ending) { recorded.current = true; economy.award('local'); trackAch({ k: 'local', mode: 'tabu' }); }
    setStore((prev) => {
      let s = markSeen(prev, shownCards(game), TABU_CARDS.length);
      if (ending) s = addGame(s, { date: new Date().toISOString(), teams: game.settings.teams, scores: scores(game) });
      return saveTabu(s);
    });
  }, [game?.phase, game?.turns.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!game) return <TabuSetup store={store} onStart={start} />;
  if (game.phase === 'ready') return <Ready game={game} onGo={() => { sfx.start(); setGame(startTurn(game)); }} />;
  if (game.phase === 'play') return <Play game={game} setGame={setGame} />;
  if (game.phase === 'summary') return <Summary game={game} onFix={(i, o) => setGame(fixPlay(game, i, o))} onNext={() => { sfx.next(); setGame(nextTurn(game)); }} />;
  return <End game={game} onReplay={() => start(game.settings)} onSetup={() => setGame(null)} />;
}

/* ------------------------------ Kurulum sahnesi ------------------------------ */

function TabuSetup({ store, onStart }: { store: TabuStore; onStart: (s: TabuSettings) => void }) {
  const init = store.settings;
  const [count, setCount] = useState(init.teams.length);
  const [names, setNames] = useState<string[]>(() => DEFAULT_TEAM_NAMES.map((d, i) => init.teams[i] || d));
  const [seconds, setSeconds] = useState(init.seconds);
  const [turns, setTurns] = useState(init.turns);
  const [passes, setPasses] = useState(init.passes);

  const teams = names.slice(0, count).map((n, i) => n.trim() || DEFAULT_TEAM_NAMES[i]);
  const dup = new Set(teams.map((t) => t.toLocaleLowerCase('tr'))).size < teams.length;
  const unseen = TABU_CARDS.length - store.seen.length;
  const solo = count === 1;
  const go = () => { if (!dup) onStart({ teams, seconds, turns, passes }); };

  return (
    <Scene tone="magenta" visual={<SceneArt id="tabu" />} title="Futbol Tabu" tagline="Anlat, ama yasak kelimeleri söyleme!" testid="scene-tabu"
      cta={<SceneButton onClick={go} disabled={dup} testid="tabu-start">Oyunu başlat</SceneButton>}>
      <SceneStats items={[
        { v: TABU_CARDS.length, l: 'Kart', c: 'violet' },
        { v: unseen, l: 'Görmediğin', c: 'green' },
        { v: store.games.length, l: 'Oynanan oyun', c: 'gold' },
      ]} />

      <SceneSeg label="Takım sayısı" options={[{ v: 1, l: 'Tek takım' }, { v: 2, l: '2 takım' }, { v: 3, l: '3 takım' }, { v: 4, l: '4 takım' }]}
        value={count} onChange={setCount} testid={(v) => `tabu-teams-${v}`} />

      <div className="scene-card tabu-names">
        {Array.from({ length: count }, (_, i) => (
          <label key={i} className={`tc-${TEAM_COLORS[i]}`}>
            <i aria-hidden="true" />
            <span className="sr-only">{i + 1}. takımın adı</span>
            <input value={names[i]} maxLength={18} placeholder={DEFAULT_TEAM_NAMES[i]} data-testid={`tabu-name-${i}`}
              onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))} />
          </label>
        ))}
        {dup && <span className="err">Takımlara farklı isim verin.</span>}
      </div>

      <SceneSeg label="Anlatma süresi" options={[45, 60, 90].map((s) => ({ v: s, l: `${s} sn` }))} value={seconds} onChange={setSeconds} testid={(v) => `tabu-sec-${v}`} />
      <SceneSeg label={solo ? 'Kaç tur?' : 'Her takım kaç kez anlatsın?'} options={[2, 3, 5].map((t) => ({ v: t, l: `${t} tur` }))} value={turns} onChange={setTurns} testid={(v) => `tabu-turns-${v}`} />
      <SceneSeg label="Tur başına pas hakkı" options={[{ v: 1, l: '1' }, { v: 3, l: '3' }, { v: 5, l: '5' }, { v: -1, l: 'Sınırsız' }]} value={passes} onChange={setPasses} testid={(v) => `tabu-pass-${v}`} />

      <SceneSteps steps={[
        solo
          ? <>Biri telefonu alır ve <b>anlatır</b>, diğerleri tahmin eder. Her turda anlatıcı değişsin.</>
          : <>Sırası gelen takımdan biri telefonu alır ve <b>anlatır</b>; takım arkadaşları tahmin eder.</>,
        <>Kartın altındaki <b>5 yasak kelimeyi</b> ve kelimenin kendisini söylemek yok. El kol hareketi, ses taklidi de yok.</>,
        <>Bilinirse <b>Doğru</b> (+1), yasak kelime ağızdan kaçarsa <b>Tabu</b> (−1), bilemiyorsan <b>Pas</b> (0).</>,
        ...(solo ? [] : [<>Rakip takımdan biri ekranı izlesin: yasak kelime söylenince <b>“Tabu!”</b> diye bağırsın.</>]),
        `!${seconds} saniye bitince elde kalan kart sayılmaz. Telefon sıradaki takıma geçer.`,
      ]} />
    </Scene>
  );
}

/* ------------------------------ Skor şeridi ------------------------------ */

function TeamScores({ game, highlight }: { game: TabuGame; highlight?: number }) {
  const s = scores(game);
  if (game.settings.teams.length === 1) return null;
  return (
    <div className="tabu-scores" data-testid="tabu-scores">
      {game.settings.teams.map((t, i) => (
        <div key={i} className={`tc-${TEAM_COLORS[i]}${highlight === i ? ' on' : ''}`}><i aria-hidden="true" /><span>{t}</span><b>{s[i]}</b></div>
      ))}
    </div>
  );
}

const turnLabel = (g: TabuGame, n: number) => `Tur ${Math.floor(n / g.settings.teams.length) + 1}/${g.settings.turns}`;

/* ------------------------------ Hazır ol ------------------------------ */

function Ready({ game, onGo }: { game: TabuGame; onGo: () => void }) {
  const team = currentTeam(game);
  const solo = game.settings.teams.length === 1;
  const name = game.settings.teams[team];
  return (
    <div className="tabu-ready tone-magenta" data-testid="tabu-ready">
      <TeamScores game={game} highlight={team} />
      <div className={`tabu-handoff tc-${TEAM_COLORS[team]}`}>
        <span className="tabu-chip">{turnLabel(game, game.turns.length)}</span>
        {solo ? <h1>Sıradaki anlatıcı hazır mı?</h1> : <h1>Sıradaki: <span>{name}</span></h1>}
        <p>{solo
          ? 'Telefonu anlatıcıya verin. Kartı yalnızca o görsün, diğerleri tahmin etsin.'
          : 'Takımdan bir anlatıcı seçin ve telefonu ona verin. Rakip takımdan biri ekranı izleyip yasak kelimeleri kontrol etsin.'}</p>
        <p className="tabu-ready-meta">{game.settings.seconds} saniye · {game.settings.passes < 0 ? 'sınırsız pas' : `${game.settings.passes} pas hakkı`}</p>
      </div>
      <div className="scene-cta"><SceneButton onClick={onGo} testid="tabu-go">Süreyi başlat</SceneButton></div>
    </div>
  );
}

/* ------------------------------ Anlatma ------------------------------ */

function Play({ game, setGame }: { game: TabuGame; setGame: (g: TabuGame) => void }) {
  const total = game.settings.seconds * 1000;
  // Kalan süre: çalışırken bitiş anına göre hesaplanır, duraklatınca saklanır
  const [paused, setPaused] = useState(false);
  const endAt = useRef(Date.now() + total);
  const left = useRef(total);
  const [ms, setMs] = useState(total);
  const lastTick = useRef(99);
  const cardRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef(game);
  gameRef.current = game;

  const pause = useCallback(() => {
    setPaused((p) => { if (!p) left.current = Math.max(0, endAt.current - Date.now()); return true; });
  }, []);
  const resume = () => { endAt.current = Date.now() + left.current; setPaused(false); };

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      const rem = Math.max(0, endAt.current - Date.now());
      setMs(rem);
      const sec = Math.ceil(rem / 1000);
      if (sec <= 5 && sec >= 1 && sec !== lastTick.current) { lastTick.current = sec; sfx.tick(); }
      if (rem <= 0) { clearInterval(t); sfx.wrong(); setGame(timeUp(gameRef.current)); }
    }, 100);
    return () => clearInterval(t);
  }, [paused, setGame]);

  // Uygulama arka plana geçerse süre durur (kart da gizlenir)
  useEffect(() => {
    const h = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, [pause]);

  const team = currentTeam(game);
  const turn = currentTurn(game);
  const card = BY_ID.get(currentCard(game))!;
  const pl = passesLeft(game);
  const pts = turn ? turnPoints(turn) : 0;
  const sec = Math.ceil(ms / 1000);
  const press = (o: TabuOutcome) => {
    if (paused) return;
    if (o === 'correct') sfx.correct();
    else if (o === 'taboo') { sfx.wrong(); pulseClass(cardRef.current?.parentElement, 'fx-shake'); }
    else sfx.next();
    setGame(act(game, o));
  };

  return (
    <div className="tabu-play" data-testid="tabu-play">
      <div className="tabu-hud">
        <span className={`tabu-team tc-${TEAM_COLORS[team]}`}><i aria-hidden="true" />{game.settings.teams[team]}</span>
        <span className={`tabu-time${sec <= 10 ? ' low' : ''}`} role="timer" aria-live="off" data-testid="tabu-time">{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</span>
        <span className="tabu-turnpts" aria-label="Bu turdaki puan">{pts > 0 ? `+${pts}` : pts}</span>
      </div>
      <div className="tabu-bar" aria-hidden="true"><i style={{ width: `${(ms / total) * 100}%` }} /></div>

      <div className="tabu-stage">
        {paused ? (
          <div className="tabu-card paused" data-testid="tabu-paused">
            <b>Duraklatıldı</b>
            <p>Kart gizlendi. Hazır olunca devam edin.</p>
            <button type="button" className="scene-btn" onClick={resume} data-testid="tabu-resume">Devam et</button>
          </div>
        ) : (
          <div className="tabu-card" key={card.id} ref={cardRef} data-testid="tabu-card">
            <span className="tabu-cat">{TABU_CATEGORY_LABEL[card.cat]}</span>
            <b className="tabu-word" data-testid="tabu-word">{card.word}</b>
            <span className="tabu-forbid">Söylemek yasak</span>
            <ul className="tabu-taboo">{card.taboo.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
      </div>

      <div className="tabu-actions">
        <button type="button" className="tabu-act taboo" onClick={() => press('taboo')} disabled={paused} data-testid="tabu-taboo">Tabu!<small>−1</small></button>
        <button type="button" className="tabu-act pass" onClick={() => press('pass')} disabled={paused || pl <= 0} data-testid="tabu-pass">Pas<small>{pl === Infinity ? 'sınırsız' : `${pl} hak`}</small></button>
        <button type="button" className="tabu-act correct" onClick={() => press('correct')} disabled={paused} data-testid="tabu-correct">Doğru<small>+1</small></button>
      </div>
      <div className="tabu-tools">
        <button type="button" onClick={() => setGame(undo(game))} disabled={paused || !turn || turn.plays.length === 0} data-testid="tabu-undo">Geri al</button>
        <span>{turnLabel(game, game.turns.length - 1)}</span>
        <button type="button" onClick={pause} disabled={paused} data-testid="tabu-pause">Duraklat</button>
      </div>
    </div>
  );
}

/* ------------------------------ Tur özeti ------------------------------ */

function Summary({ game, onFix, onNext }: { game: TabuGame; onFix: (i: number, o: TabuOutcome) => void; onNext: () => void }) {
  const turn = currentTurn(game)!;
  const pts = turnPoints(turn);
  const last = game.turns.length >= totalTurns(game);
  const next = game.settings.teams[game.turns.length % game.settings.teams.length];
  const solo = game.settings.teams.length === 1;
  return (
    <div className="tabu-summary tone-magenta" data-testid="tabu-summary">
      <div className={`tabu-handoff sm tc-${TEAM_COLORS[turn.team]}`}>
        <span className="tabu-chip">Süre bitti</span>
        <h1>{solo ? 'Bu tur' : game.settings.teams[turn.team]}: <span data-testid="tabu-turn-points">{pts > 0 ? `+${pts}` : pts}</span></h1>
      </div>
      <TeamScores game={game} />
      <section className="scene-card">
        <h2>Anlatılan kartlar</h2>
        {turn.plays.length === 0 ? <p className="scene-p muted">Bu turda kart geçilmedi.</p> : (
          <>
            <p className="tabu-fix-hint">Yanlış düğmeye basıldıysa sonucu buradan düzeltebilirsiniz.</p>
            <ul className="tabu-list">
              {turn.plays.map((p, i) => (
                <li key={i} className={`o-${p.o}`}>
                  <b>{BY_ID.get(p.id)?.word}</b>
                  <span className="tabu-mini" role="radiogroup" aria-label={`${BY_ID.get(p.id)?.word} sonucu`}>
                    {(['correct', 'pass', 'taboo'] as TabuOutcome[]).map((o) => (
                      <button key={o} type="button" role="radio" aria-checked={p.o === o} className={p.o === o ? `on o-${o}` : ''} onClick={() => onFix(i, o)}>{OUTCOME_LABEL[o]}</button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <div className="scene-cta"><SceneButton onClick={onNext} testid="tabu-next">{last ? 'Sonuçları gör' : solo ? 'Sıradaki tur' : `Sıradaki: ${next}`}</SceneButton></div>
    </div>
  );
}

/* ------------------------------ Oyun sonu ------------------------------ */

function End({ game, onReplay, onSetup }: { game: TabuGame; onReplay: () => void; onSetup: () => void }) {
  const s = scores(game);
  const top = leaders(game);
  const solo = game.settings.teams.length === 1;
  const order = useMemo(() => game.settings.teams.map((_, i) => i).sort((a, b) => s[b] - s[a]), [game]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sfx.win(); if (solo || top.length === 1) confettiParty(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st0 = teamStats(game, 0);
  return (
    <div className="tabu-end tone-magenta" data-testid="tabu-end">
      <div className={`tabu-handoff tc-${solo || top.length > 1 ? 'violet' : TEAM_COLORS[top[0]]}`}>
        <span className="tabu-chip">Oyun bitti</span>
        {solo
          ? <h1>Toplam <span data-testid="tabu-final">{s[0]}</span> puan</h1>
          : top.length > 1
            ? <h1 data-testid="tabu-final">Berabere!</h1>
            : <h1 data-testid="tabu-final"><span>{game.settings.teams[top[0]]}</span> kazandı!</h1>}
        {solo && <p>{st0.correct} doğru · {st0.pass} pas · {st0.taboo} tabu</p>}
      </div>
      {!solo && (
        <ol className="tabu-rank">
          {order.map((i, k) => {
            const st = teamStats(game, i);
            return (
              <li key={i} className={`tc-${TEAM_COLORS[i]}${top.includes(i) ? ' win' : ''}`}>
                <span className="tabu-pos">{k + 1}</span>
                <span className="tabu-rn"><b>{game.settings.teams[i]}</b><small>{st.correct} doğru · {st.pass} pas · {st.taboo} tabu</small></span>
                <b className="tabu-rs">{s[i]}</b>
              </li>
            );
          })}
        </ol>
      )}
      <div className="scene-cta">
        <SceneButton onClick={onReplay} testid="tabu-replay">Tekrar oyna</SceneButton>
        <SceneButton secondary onClick={onSetup} testid="tabu-setup">Ayarları değiştir</SceneButton>
      </div>
    </div>
  );
}
