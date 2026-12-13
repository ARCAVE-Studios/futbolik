/**
 * Gizemli Futbolcu modu.
 * GÖRSEL KURALI: Bu modda futbolcu fotoğrafı, avatar, silüet, çizim, kulüp arması veya forma görseli YOKTUR.
 * Tasarım yalnızca tipografi, renk, kart ve soyut saha çizgilerinden oluşur.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEconomy } from '../contexts/EconomyContext';
import { scoreOutcome } from '../lib/economy';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { Counter } from './common';
import { PlayerCell } from './Avatar';
import { MYSTERY_AS_OF, MYSTERY_PLAYERS, CLUE_KIND_LABEL, type MysteryPlayer } from '../data/mystery';
import { getPool, POOL_INFO } from '../data/players/pool';
import { judgeGuess, suggestionMeta } from '../lib/mysteryGuess';
import {
  CLUES, GAME_SIZE, LEVEL_LABEL, MAX_SCORE, MIXED_SPLIT, advance, applyGuess, newRound, pickGame, pointsFor,
  roundSummary, shareText, summarize, type MysteryLevel, type RoundState, type RoundSummary,
} from '../lib/mystery';
import {
  buildMysteryBoard, cleanName, loadMystery, localProfiles, markSeen, personalBest, playerKey, recordMystery, savePrefs,
  type MysteryGameRec, type MysteryProfile, type MysteryStore,
} from '../data/mysteryStore';
import { BOARD_LIMIT, type OnlineConn } from '../lib/onlineBoard';
import { openMysteryBoard } from '../lib/mysteryOnline';
import { FILTER_LABEL, topWithMe, weekStart, type BoardFilter } from '../data/streakStore';
import { supabaseEnabled } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { SignInInline } from './Account';
import { copy, fit, roundRect, type ShareOutcome } from '../lib/share';
import { formatDayTr, istanbulDateKey } from '../lib/daily';
import { DIFFICULTY_LABEL } from '../types';

const LEVELS: MysteryLevel[] = ['easy', 'medium', 'hard', 'mixed'];
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Istanbul' });
};
const asOfTr = (key: string) => formatDayTr(key, false);

/* ------------------------------ Çevrimiçi bağlantı ------------------------------ */

type OnlineStatus = 'connecting' | 'off' | 'ready' | 'error';
interface OnlineState { status: OnlineStatus; conn: OnlineConn<MysteryProfile> | null; rows: MysteryProfile[]; submit: '' | 'pending' | 'ok' | 'denied' | 'error' }

function useMysteryOnline(): [OnlineState, React.Dispatch<React.SetStateAction<OnlineState>>] {
  const { ready, user } = useAuth();
  const uid = user?.id ?? null;
  const [st, setSt] = useState<OnlineState>({ status: 'connecting', conn: null, rows: [], submit: '' });
  useEffect(() => {
    if (!ready) return;
    let alive = true; let unsub = () => {};
    (async () => {
      const conn = await openMysteryBoard(uid).catch(() => null);
      if (!alive) return;
      if (!conn) { setSt((s) => ({ ...s, status: 'off', conn: null })); return; }
      setSt((s) => ({ ...s, conn, submit: '' }));
      unsub = conn.subscribe((rows) => alive && setSt((s) => ({ ...s, rows, status: 'ready' })), () => alive && setSt((s) => ({ ...s, status: 'error' })));
    })();
    return () => { alive = false; unsub(); };
  }, [ready, uid]);
  return [st, setSt];
}
const writable = (o: OnlineState) => !!o.conn && !!o.conn.uid && o.conn.canWrite !== false && o.submit !== 'denied';

/* ------------------------------ Kök ------------------------------ */

type View = 'home' | 'play' | 'end';
type Tab = 'play' | 'board' | 'rules';

interface Game {
  level: MysteryLevel; player: string; pkey: string; list: MysteryPlayer[]; index: number;
  round: RoundState; done: RoundSummary[]; streak: number; startBest: number;
}
interface EndInfo { rec: MysteryGameRec; done: RoundSummary[]; prevBest: number; newRecord: boolean; level: MysteryLevel }

export function Mystery({ defaultName, onActiveChange }: { defaultName: string; onActiveChange: (active: boolean) => void }) {
  const { award } = useEconomy();
  const [store, setStore] = useState<MysteryStore>(loadMystery);
  const [view, setView] = useState<View>('home');
  const [tab, setTab] = useState<Tab>('play');
  const [name, setName] = useState(store.name || defaultName || '');
  const [level, setLevel] = useState<MysteryLevel>(store.level || 'mixed');
  const [game, setGame] = useState<Game | null>(null);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [online, setOnline] = useMysteryOnline();

  const active = view === 'play' && !!game;
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view, game?.index, tab]);

  const player = cleanName(name) || 'Oyuncu';

  const start = () => {
    const s = savePrefs(player, level);
    const list = pickGame(MYSTERY_PLAYERS, level, s.recent);
    setStore(markSeen(list.map((p) => p.id)));
    const pkey = playerKey(player);
    setGame({ level, player, pkey, list, index: 0, round: newRound(list[0].id), done: [], streak: 0, startBest: personalBest(s.games, pkey) });
    setEnd(null);
    setView('play');
    sfx.start();
  };

  const finish = (g: Game) => {
    const sum = summarize(g.done);
    const at = new Date().toISOString();
    const rec: MysteryGameRec = { id: `${Date.now()}`, player: g.player, pkey: g.pkey, level: g.level, score: sum.total, correct: sum.correct, wrong: sum.wrongGuesses, notFound: sum.notFound, at, day: istanbulDateKey() };
    const r = recordMystery(rec);
    setStore(r.store);
    award(scoreOutcome(sum.total, MAX_SCORE));
    if (writable(online) && online.conn) {
      const conn = online.conn;
      setOnline((s) => ({ ...s, submit: 'pending' }));
      conn.submit(g.player, sum.total, at, rec.day).then((res) => setOnline((s) => ({ ...s, submit: res })), () => setOnline((s) => ({ ...s, submit: 'error' })));
    }
    setEnd({ rec, done: g.done, prevBest: r.prevBest, newRecord: r.newRecord, level: g.level });
    setGame(null);
    setView('end');
  };

  if (view === 'play' && game) {
    return <MysteryPlay g={game} setG={setGame} onFinish={finish} />;
  }
  if (view === 'end' && end) {
    return <MysteryEnd end={end} store={store} online={online} onReplay={start}
      onBoard={() => { setTab('board'); setView('home'); }} onHome={() => { setTab('play'); setView('home'); }} />;
  }
  return (
    <div className="gf">
      <div className="sk-tabs seg" role="tablist" aria-label="Gizemli Futbolcu bölümleri">
        {([['play', 'Oyna'], ['board', 'Liderlik tablosu'], ['rules', 'Kurallar ve kaynaklar']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>
        ))}
      </div>
      {tab === 'play' && <MysteryHome name={name} setName={setName} level={level} setLevel={setLevel} store={store} onStart={start} />}
      {tab === 'board' && <MysteryBoard store={store} online={online} currentKey={playerKey(player)} />}
      {tab === 'rules' && <MysteryRules />}
    </div>
  );
}

/* ------------------------------ Ana ekran ------------------------------ */

function MysteryHome({ name, setName, level, setLevel, store, onStart }: {
  name: string; setName: (s: string) => void; level: MysteryLevel; setLevel: (l: MysteryLevel) => void; store: MysteryStore; onStart: () => void;
}) {
  const counts = useMemo(() => ({
    easy: MYSTERY_PLAYERS.filter((p) => p.difficulty === 'easy').length,
    medium: MYSTERY_PLAYERS.filter((p) => p.difficulty === 'medium').length,
    hard: MYSTERY_PLAYERS.filter((p) => p.difficulty === 'hard').length,
    mixed: MYSTERY_PLAYERS.length,
  }), []);
  const pkey = playerKey(name);
  const best = personalBest(store.games, pkey);
  const myGames = store.games.filter((g) => g.pkey === pkey);
  const valid = cleanName(name).length >= 2;
  const known = useMemo(() => localProfiles(store.games).sort((a, b) => b.best - a.best).slice(0, 6), [store.games]);
  // Futbolcu havuzunu, kullanıcı bu ekrandayken arka planda hazırla (oyun başlarken bekleme olmasın).
  useEffect(() => { const t = setTimeout(() => getPool(), 400); return () => clearTimeout(t); }, []);

  return (
    <>
      <section className="panel gf-hero">
        <div className="gf-hero-text">
          <p className="kicker">Yeni mod · 4 ipucu · 10 futbolcu</p>
          <h1>Gizemli Futbolcu</h1>
          <p className="lede">Kimliği gizli bir futbolcu, dört aşamalı ipucu. Ne kadar erken bilirsen o kadar çok puan: 1. ipucunda 4, son ipucunda 1 puan. Her ipucunda tek tahmin hakkın var.</p>
          <ul className="facts">
            <li><b>{MYSTERY_PLAYERS.length}</b> futbolcu</li>
            <li><b>{MYSTERY_PLAYERS.length * CLUES}</b> kaynaklı ipucu</li>
            <li><b>{MAX_SCORE}</b> en yüksek puan</li>
          </ul>
        </div>
        <div className="gf-qmark" aria-hidden="true"><span>?</span></div>
      </section>

      <form className="panel setup" onSubmit={(e) => { e.preventDefault(); if (valid) onStart(); }}>
        <div className="field">
          <label htmlFor="gf-name">Kullanıcı adın (liderlik tablosunda görünür)</label>
          <input id="gf-name" className="p1" value={name} maxLength={18} onChange={(e) => setName(e.target.value)} placeholder="ör. Eyüp" autoComplete="nickname" />
          {known.length > 0 && (
            <div className="chips sk-players" aria-label="Bu cihazdaki oyuncular">
              {known.map((p) => <button type="button" key={p.key} className={`chip${p.key === pkey ? ' on' : ''}`} aria-pressed={p.key === pkey} onClick={() => setName(p.name)}>{p.name} <small className="muted">· {p.best}</small></button>)}
            </div>
          )}
          {!valid && <span className="err">Kullanıcı adı en az 2 karakter olmalı.</span>}
        </div>
        <fieldset className="field">
          <legend>Zorluk</legend>
          <div className="seg gf-levels" role="radiogroup" aria-label="Zorluk">
            {LEVELS.map((l) => (
              <button type="button" key={l} role="radio" aria-checked={level === l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)} data-testid={`level-${l}`}>
                {LEVEL_LABEL[l]} <small>{counts[l]}</small>
              </button>
            ))}
          </div>
          <span className="hint">
            {level === 'mixed'
              ? `Karışık: her oyunda ${MIXED_SPLIT.easy} kolay, ${MIXED_SPLIT.medium} orta, ${MIXED_SPLIT.hard} zor futbolcu.`
              : `${LEVEL_LABEL[level]} seviyede ${counts[level]} futbolcu var; her oyunda ${GAME_SIZE} tanesi gelir.`}
            {' '}Aynı oyunda tekrar yok; son oyunlarında gördüğün futbolcular mümkün olduğunca gelmez.
          </span>
        </fieldset>
        <div className="start-foot">
          <p className="muted">{myGames.length ? <>Kişisel rekorun: <b>{best}/{MAX_SCORE}</b> · {myGames.length} oyun</> : 'İlk oyununu oyna, rekorunu kaydet.'}</p>
          <button type="submit" className="btn primary big" disabled={!valid} data-testid="gf-start">Oyuna başla</button>
        </div>
      </form>

      <section className="panel how">
        <h2>Nasıl oynanır?</h2>
        <ol>
          <li>İlk ipucu açık gelir. Futbolcunun adını yaz ve <b>Tahmin Et</b>'e bas.</li>
          <li>Her ipucu seviyesinde yalnızca <b>bir</b> tahmin hakkın var. Yanlışsa sıradaki ipucu kendiliğinden açılır.</li>
          <li>Emin değilsen tahmin etmeden <b>Yeni İpucu Aç</b> ile ilerleyebilirsin.</li>
          <li>Puan: 1. ipucu 4 · 2. ipucu 3 · 3. ipucu 2 · 4. ipucu 1 · bulunamazsa 0.</li>
          <li>4. ipucundan sonra da bilemezsen futbolcunun kimliği ve kariyer bilgileri açıklanır.</li>
        </ol>
      </section>
    </>
  );
}

/* ------------------------------ Oyun ekranı ------------------------------ */

function MysteryPlay({ g, setG, onFinish }: { g: Game; setG: (g: Game) => void; onFinish: (g: Game) => void }) {
  const p = g.list[g.index];
  const r = g.round;
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  /** Öneri listesinden seçilen futbolcunun kimliği (metin değişince sıfırlanır) */
  const [picked, setPicked] = useState<string | null>(null);
  const pool = useMemo(() => getPool(), []);
  const [flash, setFlash] = useState<{ kind: 'bad' | 'warn' | 'skip'; msg: string; id: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const over = r.status !== 'playing';
  const total = g.done.reduce((s, x) => s + x.points, 0) + (over ? r.points : 0);
  const sugg = useMemo(() => (open ? pool.search.query(text, 7) : []), [text, open, pool]);

  useEffect(() => { if (!over) inputRef.current?.focus({ preventScroll: true }); }, [r.clue, over]);
  useEffect(() => { if (over) nextRef.current?.focus({ preventScroll: true }); }, [over]);

  const update = (round: RoundState) => {
    const ended = round.status !== 'playing';
    setG({ ...g, round, streak: ended ? (round.status === 'won' ? g.streak + 1 : 0) : g.streak });
  };

  const submit = (value = text) => {
    if (over || r.usedAtLevel) return;
    const m = judgeGuess(value, p, pool, picked);
    if (m.kind === 'empty') { setFlash({ kind: 'warn', msg: 'Önce bir futbolcu adı yaz.', id: Date.now() }); return; }
    if (m.kind === 'ambiguous') {
      setFlash({ kind: 'warn', msg: `“${value.trim()}” birden fazla futbolcuya uyuyor (${m.options.join('; ')}). Listeden seç ya da daha net yaz; hakkın gitmedi.`, id: Date.now() });
      return;
    }
    const correct = m.kind === 'correct';
    const shown = m.kind === 'wrong' ? m.shown : p.name;
    const next = applyGuess(r, shown, correct);
    if (correct) { (r.clue === 0 ? sfx.perfect : sfx.correct)(); const f = inputRef.current?.closest('form'); setTimeout(() => confettiBurst(f, r.clue === 0 ? 70 : 44), 60); }
    else { sfx.wrong(); pulseClass(inputRef.current?.closest('form'), 'fx-shake', 520); }
    if (!correct) setFlash({ kind: 'bad', msg: next.status === 'lost' ? `Yanlış: ${shown} değil. İpuçları bitti.` : `Yanlış: ${shown} değil. ${next.clue + 1}. ipucu açıldı.`, id: Date.now() });
    else setFlash(null);
    setText(''); setOpen(false); setHi(-1); setPicked(null);
    update(next);
  };

  const reveal = () => {
    if (over) return;
    const next = advance(r);
    sfx.reveal();
    setFlash(next.status === 'lost' ? null : { kind: 'skip', msg: `${next.clue + 1}. ipucu açıldı. Bu futbolcu artık en fazla ${pointsFor(next.clue)} puan.`, id: Date.now() });
    setText(''); setOpen(false);
    update(next);
  };

  const next = () => {
    const done = [...g.done, roundSummary(r, p.name)];
    if (g.index + 1 >= g.list.length) { onFinish({ ...g, done }); return; }
    setFlash(null);
    sfx.next();
    setG({ ...g, done, index: g.index + 1, round: newRound(g.list[g.index + 1].id) });
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && sugg.length) { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % sugg.length); }
    else if (e.key === 'ArrowUp' && sugg.length) { e.preventDefault(); setHi((h) => (h <= 0 ? sugg.length - 1 : h - 1)); }
    else if (e.key === 'Escape') { setOpen(false); setHi(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && hi >= 0 && sugg[hi]) { setText(sugg[hi].player.name); setPicked(sugg[hi].player.id); setOpen(false); setHi(-1); } else submit();
    }
  };

  const worth = over ? 0 : pointsFor(r.clue);

  return (
    <div className={`gf gf-play${r.status === 'won' ? ' res-ok' : r.status === 'lost' ? ' res-bad' : ''}`}>
      <div className="gf-hud" aria-label="Oyun durumu">
        <div><span>Futbolcu</span><b data-testid="gf-index">{g.index + 1}/{g.list.length}</b></div>
        <div><span>Puan</span><b data-testid="gf-total">{total}</b></div>
        <div className={g.streak >= 3 ? 'hot' : ''}><span>Seri</span><b>{g.streak}</b></div>
        <div><span>Bu ipucu</span><b className="gf-worth">{over ? '—' : `${worth} p`}</b></div>
      </div>
      <div className="gf-progress" aria-hidden="true">
        {g.list.map((x, i) => {
          const d = g.done[i];
          const cls = d ? (d.foundAt !== null ? `ok c${d.foundAt + 1}` : 'bad') : i === g.index ? (r.status === 'won' ? 'ok' : r.status === 'lost' ? 'bad' : 'cur') : '';
          return <span key={x.id} className={cls} />;
        })}
      </div>

      <section className="gf-question">
        <div className="badges"><span className={`badge diff diff-${p.difficulty}`}>{DIFFICULTY_LABEL[p.difficulty]}</span><span className="badge">{LEVEL_LABEL[g.level]} oyun</span></div>
        <h2 className="gf-title">{over ? (r.status === 'won' ? 'BULDUN!' : 'KİMLİK AÇIKLANDI') : 'GİZEMLİ FUTBOLCU KİM?'}</h2>
      </section>

      <ol className="gf-clues" aria-label="İpuçları">
        {p.clues.map((c, i) => {
          const unlocked = i <= r.clue || over;
          const wrong = r.guesses.find((x) => x.clue === i && !x.correct);
          const hit = r.status === 'won' && r.foundAt === i;
          return (
            <li key={i} className={`gf-clue${unlocked ? ' open' : ' locked'}${i === r.clue && !over ? ' current' : ''}${hit ? ' hit' : ''}`} data-testid={`clue-${i + 1}`} style={{ animationDelay: `${unlocked && i === r.clue ? 0 : 0}ms` }}>
              <span className="gf-num">{i + 1}</span>
              {unlocked ? (
                <div className="gf-clue-body">
                  <span className="gf-kind">{CLUE_KIND_LABEL[c.kind]} · {pointsFor(i)} puan</span>
                  <p>{c.text}</p>
                  {wrong && <span className="gf-wrong">✗ Tahminin: {wrong.text}</span>}
                  {hit && <span className="gf-hit">✓ {pointsFor(i)} puan</span>}
                </div>
              ) : (
                <div className="gf-clue-body gf-lockbody"><span className="gf-lock" aria-hidden="true">🔒</span><span>Kilitli ipucu · {pointsFor(i)} puan</span></div>
              )}
            </li>
          );
        })}
      </ol>

      {flash && !over && <p key={flash.id} className={`gf-flash ${flash.kind}`} role="status">{flash.msg}</p>}

      {!over ? (
        <form className="panel gf-guess" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
          <label htmlFor="gf-input" className="gf-label">Tahminin ({r.clue + 1}. ipucu · tek hak)</label>
          <div className="gf-input-wrap">
            <input id="gf-input" ref={inputRef} value={text} placeholder="Futbolcunun adını yaz…" maxLength={60}
              role="combobox" aria-expanded={open && sugg.length > 0} aria-controls="gf-sugg" aria-autocomplete="list"
              aria-activedescendant={hi >= 0 ? `gf-s-${hi}` : undefined}
              onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); setHi(-1); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} data-testid="gf-input" />
            {open && sugg.length > 0 && (
              <ul id="gf-sugg" className="gf-sugg" role="listbox">
                {sugg.map((s, i) => (
                  <li key={s.player.id} id={`gf-s-${i}`} role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''} data-qid={s.player.id}
                    onMouseDown={(e) => { e.preventDefault(); setText(s.player.name); setPicked(s.player.id); setOpen(false); setHi(-1); inputRef.current?.focus(); }}>
                    <span className="gf-sg-name">{s.player.name}</span><span className="gf-sg-meta">{suggestionMeta(s.player, pool)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="gf-actions">
            <button type="submit" className="btn primary big" data-testid="gf-guess" disabled={!text.trim()}>Tahmin Et</button>
            <button type="button" className="btn ghost big" onClick={reveal} data-testid="gf-reveal">{r.clue >= CLUES - 1 ? 'Pes et, kimliği göster' : 'Yeni İpucu Aç'}</button>
          </div>
          <p className="hint">{POOL_INFO.players.toLocaleString('tr-TR')} futbolcu arasında arar. Türkçe karakter gerekmez (Caglar = Çağlar). Aynı adı taşıyan birden fazla futbolcu varsa listeden seç.</p>
        </form>
      ) : (
        <Reveal p={p} r={r} onNext={next} last={g.index + 1 >= g.list.length} nextRef={nextRef} />
      )}
    </div>
  );
}

function Reveal({ p, r, onNext, last, nextRef }: { p: MysteryPlayer; r: RoundState; onNext: () => void; last: boolean; nextRef: React.RefObject<HTMLButtonElement> }) {
  const won = r.status === 'won';
  return (
    <section className={`panel gf-reveal ${won ? 'ok' : 'bad'}`} aria-live="polite" data-testid="gf-revealed">
      <p className="gf-verdict">{won ? `Doğru! ${(r.foundAt as number) + 1}. ipucunda buldun · +${r.points} puan` : 'Bulamadın · 0 puan'}</p>
      <h3 className="gf-name" lang="en" data-testid="gf-answer">{p.name}</h3>
      <p className="muted small">{DIFFICULTY_LABEL[p.difficulty]} · Kabul edilen diğer yazımlar: {p.aliases.slice(0, 4).join(', ') || '—'}</p>
      <h4 className="gf-h4">Kariyer bilgileri</h4>
      <ul className="gf-career">{p.clues.map((c, i) => <li key={i}><b>{CLUE_KIND_LABEL[c.kind]}:</b> {c.text}</li>)}</ul>
      <div className="gf-sources">
        <span>Kaynaklar:</span>
        {p.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>)}
        <span className="muted">· Bilgilerin geçerli olduğu tarih: {asOfTr(p.asOf)}</span>
      </div>
      <div className="row center"><button ref={nextRef} className="btn primary big" onClick={onNext} data-testid="gf-next">{last ? 'Sonuçları gör' : 'Sonraki futbolcu →'}</button></div>
    </section>
  );
}

/* ------------------------------ Oyun sonu ------------------------------ */

function MysteryEnd({ end, store, online, onReplay, onBoard, onHome }: {
  end: EndInfo; store: MysteryStore; online: OnlineState; onReplay: () => void; onBoard: () => void; onHome: () => void;
}) {
  const s = summarize(end.done);
  const best = Math.max(end.prevBest, end.rec.score);
  const [share, setShare] = useState<ShareOutcome | null>(null);
  const today = istanbulDateKey();
  const localRows = useMemo(() => buildMysteryBoard(localProfiles(store.games), 'all', today), [store.games, today]);
  const localRank = localRows.find((x) => x.key === end.rec.pkey)?.rank ?? null;
  const onlineRows = useMemo(() => buildMysteryBoard(online.rows, 'all', today), [online.rows, today]);
  const me = online.conn?.uid ?? null;
  const onlineRank = me && online.submit === 'ok' ? onlineRows.find((x) => x.key === me)?.rank ?? null : null;
  const msg = s.total >= 32 ? 'Futbol ansiklopedisi!' : s.total >= 24 ? 'Çok güçlü bir performans!' : s.total >= 15 ? 'İyi iş, rekoru zorla!' : s.total > 0 ? 'Isınma turu. Rövanş zamanı!' : 'Bu sefer olmadı. Tekrar dene!';

  const doShare = async () => setShare(await shareMystery(s, LEVEL_LABEL[end.level], end.rec.player));
  useEffect(() => { if (end.newRecord) sfx.fanfare(); else sfx.win(); if (end.newRecord || s.total >= 15) { const t = setTimeout(confettiParty, 300); return () => clearTimeout(t); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="gf gf-end">
      <section className={`panel gf-end-hero${end.newRecord ? ' record' : ''}`}>
        <p className="kicker">Gizemli Futbolcu · {LEVEL_LABEL[end.level]}</p>
        <h1 className="gf-endscore"><b data-testid="gf-final"><Counter v={s.total} /></b><span>/{s.max}</span></h1>
        <p className="lede">{s.correct}/{end.done.length} futbolcuyu bildin. {msg}</p>
        {end.newRecord && <p className="gf-record">YENİ KİŞİSEL REKOR! (önceki: {end.prevBest})</p>}
      </section>

      <section className="panel">
        <div className="hl-stats gf-stats">
          <div><span className="muted">Toplam puan</span><b>{s.total}</b></div>
          <div><span className="muted">Doğru bilinen</span><b>{s.correct}</b></div>
          <div><span className="muted">Yanlış tahmin</span><b>{s.wrongGuesses}</b></div>
          <div><span className="muted">Bulunamayan</span><b>{s.notFound}</b></div>
          <div><span className="muted">Ort. ipucu (doğrularda)</span><b>{s.avgClue === null ? '—' : s.avgClue.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</b></div>
          <div><span className="muted">Kişisel en yüksek</span><b>{best}</b></div>
          <div><span className="muted">Sıralama (bu cihaz)</span><b>{localRank ? `${localRank}.` : '—'}</b></div>
          {writable(online) && <div><span className="muted">Çevrimiçi sıralama</span><b>{onlineRank ? `${onlineRank}.` : online.submit === 'pending' ? '…' : '—'}</b>
            <small className="muted">{online.submit === 'ok' ? 'kaydedildi' : online.submit === 'denied' ? 'yazma izni yok' : online.submit === 'error' ? 'kaydedilemedi' : ''}</small></div>}
        </div>
        <p className="muted">{s.best ? <>En az ipucuyla bilinen: <b>{s.best.names.join(', ')}</b> ({s.best.clue}. ipucu)</> : 'Bu oyunda doğru bilinen futbolcu yok.'}</p>
        <h3 className="hl-h3">Futbolcular</h3>
        <ol className="gf-recap">
          {end.done.map((d) => (
            <li key={d.playerId} className={d.foundAt !== null ? 'ok' : 'bad'}>
              <span className="gf-recap-name">{d.name}</span>
              <span className="muted">{d.foundAt !== null ? `${d.foundAt + 1}. ipucu` : 'bulunamadı'}{d.wrong ? ` · ${d.wrong} yanlış` : ''}</span>
              <b>+{d.points}</b>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel gf-share">
        <pre className="gf-sharetext" data-testid="gf-sharetext">{shareText(s, LEVEL_LABEL[end.level])}</pre>
        <div className="row wrap center">
          <button className="btn primary" onClick={doShare} data-testid="gf-share">Sonucu paylaş</button>
          <button className="btn ghost" onClick={async () => setShare((await copy(shareText(s, LEVEL_LABEL[end.level]))) ? 'copied' : 'failed')}>Metni kopyala</button>
        </div>
        {share && <p className="hint center-text" role="status">{share === 'copied' ? 'Panoya kopyalandı.' : share === 'shared' || share === 'shared-text' ? 'Paylaşıldı.' : share === 'cancelled' ? 'Paylaşım iptal edildi.' : 'Paylaşılamadı; metni elle kopyalayabilirsin.'}</p>}
      </section>

      <div className="row wrap center gf-endbtns">
        <button className="btn primary big" onClick={onReplay} data-testid="gf-replay">Yeni oyun</button>
        <button className="btn ghost big" onClick={onBoard}>Liderlik tablosu</button>
        <button className="btn ghost big" onClick={onHome}>Mod ana ekranı</button>
      </div>
    </div>
  );
}

/** Paylaşım görseli: yalnızca metin ve soyut saha çizgileri (futbolcu görseli yok). */
function drawMysteryCard(s: ReturnType<typeof summarize>, level: string, name: string): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 0, 1350);
  g.addColorStop(0, '#0b1d33'); g.addColorStop(1, '#050a14');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
  ctx.strokeStyle = '#22c55e2e'; ctx.lineWidth = 4;
  ctx.strokeRect(50, 50, 980, 1250);
  ctx.beginPath(); ctx.moveTo(50, 675); ctx.lineTo(1030, 675); ctx.stroke();
  ctx.beginPath(); ctx.arc(540, 675, 150, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(290, 50, 500, 180); ctx.strokeRect(290, 1120, 500, 180);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e'; ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('GİZEMLİ FUTBOLCU', 540, 330);
  ctx.fillStyle = '#93a3bb'; ctx.font = '500 38px system-ui, sans-serif';
  ctx.fillText(fit(ctx, `${name} · ${level}`, 900), 540, 395);
  roundRect(ctx, 140, 470, 800, 400, 40); ctx.fillStyle = '#0e1a2df0'; ctx.fill();
  ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(`${s.correct}/${GAME_SIZE} FUTBOLCUYU BİLDİM!`, 540, 580, 740);
  ctx.fillStyle = '#ffd166'; ctx.font = '900 200px system-ui, sans-serif';
  ctx.fillText(String(s.total), 540, 790);
  ctx.fillStyle = '#e8eef7'; ctx.font = '800 48px system-ui, sans-serif';
  ctx.fillText(`TOPLAM PUAN: ${s.total}/${s.max}`, 540, 850);
  ctx.fillStyle = '#93a3bb'; ctx.font = '500 44px system-ui, sans-serif';
  ctx.fillText('Futbol bilgine güveniyor musun?', 540, 990);
  ctx.fillStyle = '#22c55e'; ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText('ARKADAŞINA MEYDAN OKU!', 540, 1065);
  return c;
}

async function shareMystery(s: ReturnType<typeof summarize>, level: string, name: string): Promise<ShareOutcome> {
  const text = shareText(s, level);
  const nav = navigator as Navigator & { canShare?: (x: ShareData) => boolean };
  if (typeof nav.share === 'function') {
    try {
      const cv = drawMysteryCard(s, level, name);
      const blob: Blob | null = cv ? await new Promise((res) => { try { cv.toBlob((b) => res(b), 'image/png'); } catch { res(null); } }) : null;
      const file = blob ? new File([blob], 'gizemli-futbolcu.png', { type: 'image/png' }) : null;
      if (file && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], text, title: 'Gizemli Futbolcu' }); return 'shared'; }
      await nav.share({ text, title: 'Gizemli Futbolcu' });
      return 'shared-text';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}

/* ------------------------------ Liderlik tablosu ------------------------------ */

function MysteryBoard({ store, online, currentKey }: { store: MysteryStore; online: OnlineState; currentKey: string }) {
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [src, setSrc] = useState<'local' | 'online'>(online.conn ? 'online' : 'local');
  useEffect(() => { if (online.conn) setSrc('online'); }, [online.conn]);
  const today = istanbulDateKey();
  const isOnline = src === 'online';
  const meKey = isOnline ? online.conn?.uid ?? null : currentKey;
  const rows = useMemo(() => topWithMe(buildMysteryBoard(isOnline ? online.rows : localProfiles(store.games), filter, today), meKey, BOARD_LIMIT), [isOnline, online.rows, store.games, filter, today, meKey]);
  return (
    <section className="panel sk-board" data-testid="gf-leaderboard">
      <div className="sk-board-head">
        <div><p className="kicker">Gizemli Futbolcu</p><h2>Liderlik tablosu</h2></div>
        <div className="seg sm" role="radiogroup" aria-label="Tablo kaynağı">
          <button role="radio" aria-checked={!isOnline} className={!isOnline ? 'on' : ''} onClick={() => setSrc('local')}>Bu cihaz</button>
          <button role="radio" aria-checked={isOnline} className={isOnline ? 'on' : ''} onClick={() => setSrc('online')}>Çevrimiçi</button>
        </div>
      </div>
      <div className="seg sk-filter" role="radiogroup" aria-label="Zaman aralığı">
        {(['day', 'week', 'all'] as BoardFilter[]).map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{FILTER_LABEL[f]}</button>
        ))}
      </div>
      <p className="hint">
        {filter === 'day' ? `Bugün (${formatDayTr(today, false)}, TSİ) alınan en yüksek puanlar.` : filter === 'week' ? `Bu hafta (Pazartesi ${formatDayTr(weekStart(today), false)}’ten bu yana) alınan en yüksek puanlar.` : 'Tüm zamanların en yüksek puanları.'}
        {' '}Sıralama tek oyundaki en yüksek toplam puana göredir (en fazla {MAX_SCORE}); eşit puanlar aynı sırayı paylaşır. Tüm zorluk seviyeleri sayılır.
      </p>
      {isOnline && online.status === 'off' && <p className="notice warn">{supabaseEnabled ? 'Çevrimiçi tablo şu an kullanılamıyor.' : 'Çevrimiçi tablo bu görünümde kullanılamıyor. Oyun claude.ai’daki paylaşılan bağlantıdan, oturum açılmış olarak açıldığında sunucudaki ortak tabloya bağlanır.'} Sahte veya örnek global sıralama gösterilmez; şu an yalnızca “Bu cihaz” tablosu çalışıyor.</p>}
      {isOnline && online.status === 'error' && <p className="notice warn">Çevrimiçi tabloya şu an ulaşılamıyor. Sonra tekrar dene.</p>}
      {isOnline && online.status === 'connecting' && <p className="muted">Çevrimiçi tabloya bağlanılıyor…</p>}
      {isOnline && online.conn?.kind === 'supabase' && !online.conn.uid && (
        <div className="notice lb-signin"><span>Puanlarını bu tabloya yazdırmak için giriş yap (e-posta ya da Google). Giriş yapmadan oynadığın oyunlar bu cihazda saklanır.</span><SignInInline /></div>
      )}
      {isOnline && online.conn?.uid && !writable(online) && <p className="notice warn">Bu hesapla tabloyu görebilirsin ama sonuç gönderemezsin (yalnızca görüntüleme izni). Sonuçların bu cihazda saklanır.</p>}
      {(!isOnline || online.status === 'ready') && (rows.length === 0 ? (
        <p className="muted sk-empty">{isOnline ? 'Çevrimiçi tabloda bu dönem için henüz sonuç yok. İlk skoru sen yaz!' : 'Bu dönem için bu cihazda henüz oyun yok.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="sk-lb">
            <thead><tr><th className="num">Sıra</th><th>Oyuncu</th><th className="num">En yüksek puan</th><th className="num">Oyun</th><th>Tarih</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.key} className={`${x.rank <= 3 ? `top top${x.rank}` : ''}${x.key === meKey ? ' me' : ''}`}>
                  <td className="num"><span className="sk-rank">{x.rank}</span></td>
                  <td className="sk-pname"><PlayerCell name={x.name} avatar={x.avatar} team={x.team} look={x.look} online={isOnline} me={x.key === meKey} /></td>
                  <td className="num"><b className="sk-lbstreak">{x.score}</b><small className="muted">/{MAX_SCORE}</small></td>
                  <td className="num">{x.games}</td>
                  <td className="nowrap">{fmtDate(x.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {!isOnline && <p className="hint">“Bu cihaz” tablosu bu tarayıcıda oynayan tüm kullanıcı adlarını sıralar; veriler yalnızca bu cihazda saklanır.</p>}
    </section>
  );
}

/* ------------------------------ Kurallar ve kaynaklar ------------------------------ */

function MysteryRules() {
  const [q, setQ] = useState('');
  const n = q.trim().toLocaleLowerCase('tr');
  return (
    <>
      <section className="panel how">
        <h2>Veri ve kaynaklar</h2>
        <p className="muted">Soru bankasında {MYSTERY_PLAYERS.length} futbolcu ve {MYSTERY_PLAYERS.length * CLUES} ipucu var. Bilgilerin geçerli olduğu tarih: {asOfTr(MYSTERY_AS_OF)}.</p>
        <ol>
          <li>Kulüp, millî takım, doğum yılı, pozisyon ve bireysel ödül bilgileri Wikidata kariyer kayıtlarıyla karşılaştırıldı.</li>
          <li>Her ipucundaki kontrol edilebilir ifade (kulüp, turnuva, rekor, sayı) futbolcunun İngilizce Wikipedia makalesinde arandı; makalede bulunamayan ipucu düzeltildi ya da çıkarıldı.</li>
          <li>Transfermarkt bağlantıları, Wikidata'daki resmî Transfermarkt oyuncu numarasından üretilir; Transfermarkt'tan veri kazınmadı.</li>
          <li>Hâlâ oynayan futbolcularda “şu an oynadığı kulüp” gibi hızla eskiyen bilgiler ipucu yapılmadı.</li>
        </ol>
        <p className="hint">Bu modda hiçbir futbolcu fotoğrafı, avatarı, silüeti, çizimi, kulüp arması veya forma görseli kullanılmaz.</p>
      </section>
      <section className="panel">
        <div className="row between wrap"><h2>Futbolcu listesi</h2><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Futbolcu ara (cevapları gösterir)" aria-label="Futbolcu ara" style={{ maxWidth: 320 }} /></div>
        <p className="hint">Liste cevapları içerir; oyundan önce bakmamanı öneririz. Kaynak bağlantıları her satırda.</p>
        {n.length >= 2 ? (
          <ul className="gf-srclist">
            {MYSTERY_PLAYERS.filter((p) => p.name.toLocaleLowerCase('tr').includes(n)).map((p) => (
              <li key={p.id}><b>{p.name}</b> <span className="muted">· {DIFFICULTY_LABEL[p.difficulty]}</span>
                <span className="gf-sources">{p.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>)}</span></li>
            ))}
          </ul>
        ) : <p className="muted">Kaynaklarını görmek istediğin futbolcunun adından en az 2 harf yaz.</p>}
      </section>
    </>
  );
}
