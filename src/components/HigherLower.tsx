import { useEffect, useMemo, useRef, useState } from 'react';
import { useEconomy } from '../contexts/EconomyContext';
import { streakOutcome } from '../lib/economy';
import { createPortal } from 'react-dom';
import { DIFFICULTY_LABEL } from '../types';
import { GROUP_LABEL, PENDING_CATEGORIES, STAT_SETS, STAT_SET, type CmpGroup, type Entity, type StatSource } from '../data/compare';
import { confettiBurst, confettiParty, sfx } from '../lib/fx';
import { Counter } from './common';
import { PlayerCell } from './Avatar';
import { allPairs, correctSide, type HLAnswer, type HLQuestion } from '../lib/higherLower';
import { loadHL, savePrefs } from '../data/hlStore';
import { StreakDeck } from '../lib/streakDeck';
import {
  BADGES, BADGE_NAME, FILTER_LABEL, MILESTONES, MILESTONE_TEXT, buildBoard, cleanName, deletePlayer, endMessage, heatOf, loadStreak, periodStat,
  playerKey, rankFor, recordGame, setCurrentPlayer, summarizeProfile, topWithMe, weekStart,
  type BoardFilter, type PlayerProfile, type StreakGame, type StreakStore, type WrongInfo,
} from '../data/streakStore';
import { BOARD_LIMIT, openHLBoard, type OnlineConn } from '../lib/onlineBoard';
import { supabaseEnabled } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { SignInInline } from './Account';
import { drawStreakCard, shareStreak, streakShareText, type StreakShareData } from '../lib/hlShare';
import { copy, type ShareOutcome } from '../lib/share';
import { formatNumber } from '../lib/number';
import { formatDayTr, istanbulDateKey } from '../lib/daily';

const GROUPS: CmpGroup[] = ['player', 'club', 'tournament'];

const initials = (name: string) => {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 3).toLocaleUpperCase('tr');
  return (parts[0][0] + parts[parts.length - 1][0]).toLocaleUpperCase('tr');
};

/** Kart simgesi: futbolcu = renkli madalyonda baş harfler, kulüp = renkli rozette baş harfler, turnuva = kupa. Gerçek görsel/arma/forma yok. */
function Crest({ e }: { e: Entity }) {
  const [a, b] = e.colors;
  const id = `g-${e.key}`;
  if (e.kind === 'club') {
    return (
      <svg className="hl-crest" viewBox="0 0 100 116" aria-hidden="true">
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stopColor={a} /><stop offset=".5" stopColor={b} /></linearGradient></defs>
        {/* Arma değil: kulüp renklerinde düz yuvarlatılmış rozet + baş harfler (logo/arma kullanılmaz). */}
        <rect x="6" y="10" width="88" height="96" rx="22" fill={`url(#${id})`} stroke="#ffffffcc" strokeWidth="4" />
        <rect x="14" y="44" width="72" height="26" rx="6" fill="#060c17cc" />
        <text x="50" y="63" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" fontFamily="Barlow Condensed, Inter, sans-serif">{initials(e.name)}</text>
      </svg>
    );
  }
  if (e.kind === 'edition') {
    return (
      <svg className="hl-crest" viewBox="0 0 100 116" aria-hidden="true">
        <circle cx="50" cy="52" r="46" fill={a} opacity=".9" /><circle cx="50" cy="52" r="46" fill="none" stroke={b} strokeWidth="6" />
        <path d="M32 26 h36 v10 c0 14 -8 24 -18 26 c-10 -2 -18 -12 -18 -26z" fill="#ffd166" stroke="#7a5a00" strokeWidth="2" />
        <rect x="45" y="61" width="10" height="12" fill="#ffd166" /><rect x="36" y="73" width="28" height="8" rx="2" fill="#ffd166" stroke="#7a5a00" strokeWidth="2" />
        <rect x="18" y="88" width="64" height="24" rx="6" fill="#060c17dd" />
        <text x="50" y="106" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff" fontFamily="Barlow Condensed, Inter, sans-serif">{e.key.slice(2)}</text>
      </svg>
    );
  }
  return (
    <svg className="hl-crest" viewBox="0 0 100 116" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <circle cx="50" cy="56" r="47" fill={`url(#${id})`} stroke="#ffffffcc" strokeWidth="4" />
      {/* Yalnızca baş harfler: futbolcu/forma görseli kullanılmaz. */}
      <circle cx="50" cy="56" r="30" fill="#060c17b3" />
      <text x="50" y="65" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" fontFamily="Barlow Condensed, Inter, sans-serif">{initials(e.name)}</text>
    </svg>
  );
}

/** Değeri 0'dan hedefe sayarak gösterir. */
function CountUp({ to, decimals = 0, run }: { to: number; decimals?: number; run: boolean }) {
  const [v, setV] = useState(run ? 0 : to);
  useEffect(() => {
    if (!run) { setV(to); return; }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setV(to); return; }
    let raf = 0; const t0 = performance.now(); const dur = 900;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      setV(k >= 1 ? to : to * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, run]);
  return <>{formatNumber(decimals ? Math.round(v * 10 ** decimals) / 10 ** decimals : Math.round(v), decimals)}</>;
}

function SourceLine({ s }: { s: StatSource }) {
  return (
    <span className="hl-src">
      Kaynak: <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> · Son güncelleme: {s.asOf}
    </span>
  );
}

function Sources({ q }: { q: HLQuestion }) {
  const list: StatSource[] = [q.set.source];
  for (const side of [q.left, q.right]) if (side.entry.source && !list.some((s) => s.url === side.entry.source!.url)) list.push(side.entry.source);
  return <div className="hl-sources">{list.map((s) => <SourceLine key={s.url} s={s} />)}</div>;
}

/* ------------------------------------------------------------------ */
/* ------------------------------ Çevrimiçi bağlantı ------------------------------ */

type OnlineStatus = 'connecting' | 'off' | 'ready' | 'error';
interface OnlineState { status: OnlineStatus; conn: OnlineConn<PlayerProfile> | null; rows: PlayerProfile[]; confirmed: boolean; slow: boolean; submit: '' | 'pending' | 'ok' | 'denied' | 'error' }

function useOnline(): [OnlineState, React.Dispatch<React.SetStateAction<OnlineState>>] {
  const { ready, user } = useAuth();
  const uid = user?.id ?? null;
  const [st, setSt] = useState<OnlineState>({ status: 'connecting', conn: null, rows: [], confirmed: false, slow: false, submit: '' });
  useEffect(() => {
    if (!ready) return;
    let alive = true; let unsub = () => {}; let timer = 0;
    const start = async () => {
      // Web: Supabase; artifact: claude.ai `db` (birkaç saniye içinde hazır olmazsa yalnızca yerel tablo).
      const conn = await openHLBoard(uid).catch(() => null);
      if (!alive) return;
      if (!conn) { setSt((s) => ({ ...s, status: 'off', conn: null })); return; }
      setSt((s) => ({ ...s, conn, submit: '' }));
      timer = window.setTimeout(() => alive && setSt((s) => ({ ...s, slow: !s.confirmed })), 10000);
      unsub = conn.subscribe(
        (rows, confirmed) => { if (!alive) return; if (confirmed) clearTimeout(timer); setSt((s) => ({ ...s, rows, confirmed: s.confirmed || confirmed, slow: confirmed ? false : s.slow, status: 'ready' })); },
        () => { clearTimeout(timer); if (alive) setSt((s) => ({ ...s, status: 'error' })); });
    };
    start();
    return () => { alive = false; clearTimeout(timer); unsub(); };
  }, [ready, uid]);
  return [st, setSt];
}

const onlineWritable = (o: OnlineState) => !!o.conn && !!o.conn.uid && o.conn.canWrite !== false && o.submit !== 'denied';
/** Çevrimiçi tablodaki “ben” anahtarı (giriş yapılmamışsa yok). */
const onlineMe = (o: OnlineState) => o.conn?.uid ?? null;

/* ------------------------------ Kök bileşen ------------------------------ */

type View = 'home' | 'play' | 'end';
type Tab = 'play' | 'board' | 'profile';

interface PlayState {
  q: HLQuestion; n: number; streak: number; ans: HLAnswer | null; log: HLAnswer[];
  ranked: boolean; player: string; pkey: string; startBest: number; recordHit: boolean; over: boolean;
}
interface EndInfo { game: StreakGame; prevBest: number; newRecord: boolean; log: HLAnswer[]; cycle: number }
interface Overlay { id: number; n: number; milestone: boolean; record: boolean }

/** Doğru cevaptan sonra geri bildirimin ekranda kaldığı süre (sayaç animasyonu 900 ms). */
const AUTO_NEXT_MS = 1150;
/** Kutlama ekranı kapandıktan sonra kısa bekleme. */
const AUTO_NEXT_AFTER_OVERLAY_MS = 250;
/** Eski sorunun çıkış animasyonu. */
const LEAVE_MS = 180;
/** Yeni soru geldikten sonra kısa tıklama kilidi (geçiş sırasındaki hızlı/çift tıklamalar sayılmaz). */
const ENTER_LOCK_MS = 220;

const fmtDate = (iso: string, withTime = false) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('tr-TR', withTime ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' } : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Istanbul' });
};

export function HigherLower({ defaultName, onActiveChange }: { defaultName: string; onActiveChange: (active: boolean) => void }) {
  const { award } = useEconomy();
  const legacy = useMemo(loadHL, []);
  const [store, setStore] = useState<StreakStore>(loadStreak);
  const [view, setView] = useState<View>('home');
  const [tab, setTab] = useState<Tab>('play');
  const [name, setName] = useState(store.current || legacy.name || defaultName || '');
  const [setIds, setSetIds] = useState<string[]>(legacy.setIds.filter((id) => STAT_SET.has(id)));
  const [practice, setPractice] = useState(false);
  const [game, setGame] = useState<PlayState | null>(null);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [online, setOnline] = useOnline();
  const deck = useRef<StreakDeck | null>(null);
  const live = useRef<PlayState | null>(null);
  live.current = game;
  const [leaving, setLeaving] = useState(false);
  const revealAt = useRef(0);
  const lockUntil = useRef(0);

  const active = view === 'play' && !!game && !game.over;
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view, game?.n, tab]);

  const player = cleanName(name) || 'Oyuncu';

  /** Oyunu bitirir ve sonucu HEMEN kalıcı olarak kaydeder (yanlış cevap anında, çıkışta ya da sayfa kapanırken). */
  const finish = (g: PlayState, ended: 'wrong' | 'quit', wrong?: WrongInfo): EndInfo => {
    const at = new Date().toISOString();
    const rec: StreakGame = { id: `${Date.now()}`, player: g.player, pkey: g.pkey, streak: g.streak, at, day: istanbulDateKey(), ranked: g.ranked, ended, wrong };
    const r = recordGame(rec, g.log.map((a) => a.q.id));
    setStore(r.store);
    award(streakOutcome(g.streak));
    if (g.ranked && onlineWritable(online) && online.conn) {
      const conn = online.conn;
      setOnline((s) => ({ ...s, submit: 'pending' }));
      conn.submit(g.player, g.streak, at, rec.day).then((res) => setOnline((s) => ({ ...s, submit: res })), () => setOnline((s) => ({ ...s, submit: 'error' })));
    }
    return { game: rec, prevBest: r.prevBest, newRecord: r.newRecord, log: g.log, cycle: deck.current?.cycle ?? 0 };
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Oyun ortasında çıkılırsa (menü, sekme kapatma) ulaşılan seri kaybolmaz.
  useEffect(() => {
    const flush = () => {
      const g = live.current;
      if (g && !g.over && g.log.length > 0) { live.current = { ...g, over: true }; finishRef.current(g, 'quit'); }
    };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  const start = () => {
    const ranked = !practice;
    const ids = ranked ? [] : setIds;
    const s = setCurrentPlayer(player); setStore(s);
    savePrefs(player, setIds);
    deck.current = new StreakDeck({ setIds: ids, avoid: s.recent });
    const pkey = playerKey(player);
    setGame({ q: deck.current.next(), n: 1, streak: 0, ans: null, log: [], ranked, player, pkey, startBest: s.players[pkey]?.best ?? 0, recordHit: false, over: false });
    setEnd(null); setOverlay(null); setLeaving(false); lockUntil.current = 0; setView('play');
    sfx.start();
  };

  const pick = (side: 'left' | 'right') => {
    const g = live.current;
    if (!g || g.ans || g.over) return; // tahmin kilitlenir; çift tıklama sayılmaz
    if (performance.now() < lockUntil.current) return; // yeni soru henüz yerleşiyor
    revealAt.current = performance.now();
    const correct = correctSide(g.q) === side;
    const ans: HLAnswer = { q: g.q, pick: side, correct };
    if (correct) {
      const streak = g.streak + 1;
      const record = g.ranked && !g.recordHit && g.startBest > 0 && streak > g.startBest;
      const milestone = MILESTONES.includes(streak);
      if (record || milestone) setOverlay({ id: Date.now(), n: streak, milestone, record });
      else sfx.correct();
      const cardEl = document.querySelectorAll('.hl-arena .hl-card')[side === 'left' ? 0 : 1];
      setTimeout(() => confettiBurst(cardEl, streak >= 10 ? 60 : 40), 80);
      const ng = { ...g, ans, streak, log: [...g.log, ans], recordHit: g.recordHit || record };
      live.current = ng; setGame(ng);
    } else {
      const w = correctSide(g.q);
      const wrong: WrongInfo = {
        qid: g.q.id, setLabel: g.q.set.label, question: g.q.set.question, unit: g.q.set.unit, decimals: g.q.set.decimals ?? 0, measure: g.q.set.measure, source: g.q.set.source,
        picked: { name: g.q[side].entity.name, value: g.q[side].entry.v }, correct: { name: g.q[w].entity.name, value: g.q[w].entry.v },
      };
      sfx.wrong();
      const ng = { ...g, ans, over: true };
      live.current = ng; setGame(ng);
      setEnd(finish({ ...g, log: [...g.log, ans] }, 'wrong', wrong));
    }
  };

  /** Yalnızca yanlış cevaptan sonra: mevcut oyun sonu ekranını açar. */
  const showEnd = () => { if (live.current?.over) setView('end'); };

  /** Doğru cevaptan sonra otomatik olarak sonraki soruya geçer; aynı soru için yalnızca bir kez çalışır. */
  const advance = (n: number) => {
    const g = live.current;
    if (!g || g.over || g.n !== n || !g.ans?.correct || !deck.current) return;
    const ng: PlayState = { ...g, q: deck.current.next(), n: g.n + 1, ans: null };
    lockUntil.current = performance.now() + ENTER_LOCK_MS;
    live.current = ng; setGame(ng); setLeaving(false);
    sfx.next();
  };
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  const autoN = view === 'play' && game && !game.over && game.ans?.correct ? game.n : 0;
  useEffect(() => {
    if (!autoN || overlay) return; // kutlama ekranı açıkken bekle, kapanınca devam et
    const wait = Math.max(AUTO_NEXT_AFTER_OVERLAY_MS, AUTO_NEXT_MS - (performance.now() - revealAt.current));
    const t1 = setTimeout(() => setLeaving(true), wait);
    const t2 = setTimeout(() => advanceRef.current(autoN), wait + LEAVE_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [autoN, overlay]);

  const today = istanbulDateKey();
  const players = Object.values(store.players);

  if (view === 'play' && game) {
    return <>
      <StreakPlay g={game} leaving={leaving} onPick={pick} onEnd={showEnd} players={players} online={online} today={today} cycle={deck.current?.cycle ?? 0} poolSize={deck.current?.pool.length ?? 0} />
      {overlay && <CelebrationOverlay key={overlay.id} o={overlay} onDone={() => setOverlay(null)} />}
    </>;
  }
  if (view === 'end' && end) {
    return <StreakEnd end={end} store={store} online={online} today={today}
      onReplay={start} onBoard={() => { setTab('board'); setView('home'); }} onProfile={() => { setTab('profile'); setView('home'); }} onHome={() => { setTab('play'); setView('home'); }} />;
  }

  return (
    <div className="hl-setup">
      <div className="sk-tabs seg" role="tablist" aria-label="Hangisi Daha Fazla? bölümleri">
        {([['play', 'Oyna'], ['board', 'Liderlik tablosu'], ['profile', 'Profil ve istatistik']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>
        ))}
      </div>
      {tab === 'play' && <StreakHome name={name} setName={setName} store={store} practice={practice} setPractice={setPractice}
        setIds={setIds} setSetIds={setSetIds} onStart={start} today={today} online={online} />}
      {tab === 'board' && <Leaderboard players={players} online={online} currentKey={playerKey(player)} today={today} />}
      {tab === 'profile' && <Profile store={store} current={playerKey(player)} legacyCount={legacy.history.length} today={today}
        onSelect={(n) => { setName(n); setStore(setCurrentPlayer(n)); }} onDelete={(k) => setStore(deletePlayer(k))} />}
    </div>
  );
}

/* ------------------------------ Ana ekran (Oyna) ------------------------------ */

function StreakHome({ name, setName, store, practice, setPractice, setIds, setSetIds, onStart, today, online }: {
  name: string; setName: (s: string) => void; store: StreakStore; practice: boolean; setPractice: (b: boolean) => void;
  setIds: string[]; setSetIds: (s: string[]) => void; onStart: () => void; today: string; online: OnlineState;
}) {
  const [showData, setShowData] = useState(false);
  const pkey = playerKey(name);
  const prof = store.players[pkey];
  const sum = summarizeProfile(prof, today);
  const localRows = useMemo(() => buildBoard(Object.values(store.players), 'all', today), [store, today]);
  const rank = prof ? localRows.find((r) => r.key === pkey)?.rank : undefined;
  const pairCount = useMemo(() => allPairs(practice && setIds.length ? STAT_SETS.filter((s) => setIds.includes(s.id)) : STAT_SETS).length, [practice, setIds]);
  const toggle = (id: string) => setSetIds(setIds.includes(id) ? setIds.filter((x) => x !== id) : [...setIds, id]);
  const toggleGroup = (g: CmpGroup) => {
    const gIds = STAT_SETS.filter((s) => s.group === g).map((s) => s.id);
    const all = gIds.every((id) => setIds.includes(id));
    setSetIds(all ? setIds.filter((id) => !gIds.includes(id)) : Array.from(new Set([...setIds, ...gIds])));
  };
  const validName = cleanName(name).length >= 2;
  const canStart = validName && (!practice || (setIds.length > 0 && pairCount >= 10));
  const known = Object.values(store.players).sort((a, b) => b.best - a.best).slice(0, 8);

  return (
    <>
      <section className="panel hl-hero">
        <div className="hl-hero-text">
          <p className="kicker">Sonsuz seri · Yanlış yapana kadar devam</p>
          <h1>Hangisi Daha Fazla?</h1>
          <p className="lede">İki futbolcu, iki kulüp ya da iki turnuva. Aynı istatistik, tek soru: hangisinin rakamı daha yüksek? Her doğru seriyi 1 artırır, ilk yanlışta oyun biter.</p>
          <ul className="facts">
            <li><b>∞</b> soru sınırı yok</li>
            <li><b>{formatNumber(allPairs().length, 0)}</b> doğrulanmış eşleşme</li>
            <li><b>{STAT_SETS.length}</b> kategori</li>
          </ul>
        </div>
        <div className="sk-hero-mini" aria-hidden="true"><span>🔥</span><b>{sum.best}</b><small>REKORUN</small></div>
      </section>

      <form className="panel setup" onSubmit={(e) => { e.preventDefault(); if (canStart) onStart(); }}>
        <div className="field">
          <label htmlFor="hl-name">Kullanıcı adın (liderlik tablosunda görünür)</label>
          <input id="hl-name" className="p1" value={name} maxLength={18} onChange={(e) => setName(e.target.value)} placeholder="ör. Eyüp" autoComplete="nickname" />
          {known.length > 0 && (
            <div className="chips sk-players" aria-label="Bu cihazdaki oyuncular">
              {known.map((p) => <button type="button" key={p.key} className={`chip${p.key === pkey ? ' on' : ''}`} aria-pressed={p.key === pkey} onClick={() => setName(p.name)}>{p.name} <small className="muted">· {p.best}</small></button>)}
            </div>
          )}
          {!validName && <span className="err">Kullanıcı adı en az 2 karakter olmalı.</span>}
        </div>

        <fieldset className="field">
          <legend>Oyun türü</legend>
          <div className="seg" role="radiogroup">
            <button type="button" role="radio" aria-checked={!practice} className={!practice ? 'on' : ''} onClick={() => setPractice(false)}>Resmî seri (tüm kategoriler)</button>
            <button type="button" role="radio" aria-checked={practice} className={practice ? 'on' : ''} onClick={() => setPractice(true)}>Antrenman (kategori seç)</button>
          </div>
          <span className="hint">{practice ? 'Antrenman oyunları rekorlara ve liderlik tablosuna işlenmez.' : 'Herkes aynı kurallarla oynar: karışık kategoriler, her 10 soruda 3 kolay · 4 orta · 3 zor. Sonuç rekorlarına ve liderlik tablosuna işlenir.'}</span>
        </fieldset>

        {practice && (
          <div className="filters hl-cats">
            {GROUPS.map((g) => {
              const sets = STAT_SETS.filter((s) => s.group === g);
              const all = sets.every((s) => setIds.includes(s.id));
              return (
                <fieldset className="field" key={g}>
                  <legend className="row between"><span>{GROUP_LABEL[g]}</span><button type="button" className="link-btn sm" onClick={() => toggleGroup(g)}>{all ? 'Hiçbirini seçme' : 'Hepsini seç'}</button></legend>
                  <div className="chips">
                    {sets.map((s) => (
                      <button type="button" key={s.id} aria-pressed={setIds.includes(s.id)} className={`chip hlg-${g}${setIds.includes(s.id) ? ' on' : ''}`} onClick={() => toggle(s.id)}>{s.label}</button>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}

        <div className="start-foot">
          <p className={canStart || !validName ? 'muted' : 'err'}>
            {practice && setIds.length === 0 ? 'En az bir kategori seç.'
              : practice && pairCount < 10 ? `Seçimine uyan yalnızca ${pairCount} eşleşme var; kategori ekle.`
                : `${formatNumber(pairCount, 0)} eşleşmelik havuz. Bir oyunda aynı karşılaştırma tekrar gelmez.`}
          </p>
          <button className="btn primary big" type="submit" disabled={!canStart}>Seriye başla 🔥</button>
        </div>
      </form>

      {prof && (
        <section className="panel">
          <div className="row between wrap"><h2>{prof.name}</h2><span className="muted small">{onlineWritable(online) ? 'Çevrimiçi tabloya bağlı' : 'Bu cihazda kayıtlı'}</span></div>
          <div className="hl-stats">
            <div><span className="muted">Kişisel rekor</span><b className="gold-t">{sum.best}</b></div>
            <div><span className="muted">Bugünkü en iyi</span><b>{sum.today}</b></div>
            <div><span className="muted">Son oyun</span><b>{sum.last}</b></div>
            <div><span className="muted">Sıralama (bu cihaz)</span><b>{rank ? `${rank}.` : '—'}</b></div>
            <div><span className="muted">Oyun</span><b>{sum.games}</b></div>
          </div>
        </section>
      )}

      <section className="panel how">
        <h2>Nasıl oynanır?</h2>
        <ol>
          <li>İki kart çıkar; rakamlar tahmin edene kadar gizlidir. Değeri daha yüksek olan karta dokun (klavyede ← / →).</li>
          <li>Her doğru cevap <b>seriyi 1 artırır</b>. Soru sınırı yoktur.</li>
          <li>İlk yanlış cevapta seri biter; sonucun ve rekorun anında kaydedilir.</li>
          <li>5, 10, 20, 30, 50 ve 100’de özel kutlama; 10, 20, 30, 50 ve 100’de kalıcı rozet kazanırsın.</li>
        </ol>
      </section>

      <section className="panel">
        <button type="button" className="link-btn" onClick={() => setShowData((v) => !v)} aria-expanded={showData}>{showData ? 'Veri bilgisini gizle' : 'Veriler nereden geliyor? (kategoriler, ölçüm tanımları, kaynaklar)'}</button>
        {showData && (
          <div className="hl-data">
            <p className="muted">Her soruda iki taraf aynı tablodan, aynı ölçüm tanımıyla gelir. Zorluk, iki değerin birbirine yakınlığından hesaplanır (yakın değerler = zor). Havuz büyüdükçe yeni doğrulanmış setler otomatik olarak seriye katılır.</p>
            <ul>
              {STAT_SETS.map((s) => (
                <li key={s.id}><b>{s.label}</b> <span className="muted">({s.entries.length} kayıt)</span><br /><span className="small">{s.measure}</span><br /><SourceLine s={s.source} /></li>
              ))}
            </ul>
            <h3 className="hl-h3">Henüz eklenmeyen kategoriler</h3>
            <ul>{PENDING_CATEGORIES.map((p) => <li key={p.label}><b>{p.label}:</b> <span className="small">{p.reason}</span></li>)}</ul>
          </div>
        )}
      </section>
    </>
  );
}

/* ------------------------------ Seri göstergesi ------------------------------ */

function StreakHud({ streak, best, rank, rankScope, record }: { streak: number; best: number; rank: number | null; rankScope: string; record: boolean }) {
  const heat = heatOf(streak);
  return (
    <div className={`sk-hud heat-${heat}${record ? ' record' : ''}`}>
      <div className="sk-main" aria-live="polite" aria-label={`Mevcut seri ${streak}`}>
        <span className="sk-label">MEVCUT SERİ</span>
        <b className="sk-num" key={streak} data-testid="hl-streak">{streak}</b>
        <span className="sk-sub">ART ARDA DOĞRU CEVAP</span>
        {heat > 0 && <span className="sk-flames" aria-hidden="true">{'🔥'.repeat(Math.min(heat, 4))}</span>}
      </div>
      <div className="sk-side">
        <div className={record ? 'rec' : ''}><span>Kişisel rekor</span><b data-testid="hl-best">{best}</b>{record && <em>YENİ!</em>}</div>
        <div><span>Sıralama</span><b data-testid="hl-rank">{rank ? `${rank}.` : '—'}</b><small>{rankScope}</small></div>
        <div><span>Sonraki hedef</span><b>{best + 1}</b></div>
      </div>
    </div>
  );
}

function CelebrationOverlay({ o, onDone }: { o: Overlay; onDone: () => void }) {
  useEffect(() => { sfx.fanfare(); confettiParty(); }, []);
  useEffect(() => { const t = setTimeout(onDone, o.record && o.milestone ? 3200 : 2400); return () => clearTimeout(t); }, [o, onDone]);
  const m = MILESTONE_TEXT[o.n];
  return createPortal(
    <div className={`sk-overlay${o.record ? ' record' : ''} heat-${heatOf(o.n)}`} role="status" data-testid="celebration" onClick={onDone}>
      <div className="confetti" aria-hidden="true">{Array.from({ length: o.n >= 20 || o.record ? 40 : 24 }, (_, i) => <i key={i} style={{ '--i': i, left: `${(i * 37) % 100}%`, animationDelay: `-${((i * 53) % 29) / 10}s`, animationDuration: `${2 + ((i * 17) % 13) / 10}s` } as React.CSSProperties} />)}</div>
      <div className="sk-burst">
        {o.record && <p className="sk-o-rec">🏆 YENİ KİŞİSEL REKOR!</p>}
        {o.milestone && m ? <><p className="sk-o-big">{m.title}</p><p className="sk-o-text">{m.text}</p></> : <p className="sk-o-big">{o.n}</p>}
      </div>
    </div>, document.body,
  );
}

/* ------------------------------ Oyun ------------------------------ */

function StreakPlay({ g, leaving, onPick, onEnd, players, online, today, cycle, poolSize }: {
  g: PlayState; leaving: boolean; onPick: (s: 'left' | 'right') => void; onEnd: () => void; players: PlayerProfile[]; online: OnlineState; today: string; cycle: number; poolSize: number;
}) {
  const { q, ans } = g;
  const revealed = !!ans;
  const win = correctSide(q);
  const nextRef = useRef<HTMLButtonElement>(null);
  const best = Math.max(g.startBest, g.streak);
  const record = g.ranked && g.startBest > 0 && g.streak > g.startBest;

  const useOnlineRank = g.ranked && online.status === 'ready' && onlineWritable(online) && online.rows.length > 0;
  const rows = useMemo(() => buildBoard(useOnlineRank ? online.rows : players, 'all', today), [useOnlineRank, online.rows, players, today]);
  const rawRank = g.ranked ? rankFor(rows, useOnlineRank ? onlineMe(online)! : g.pkey, best) : null;
  // Supabase yalnızca ilk 20'yi döndürür: daha aşağısı için kesin sıra bilinmez.
  const rank = rawRank && useOnlineRank && online.conn?.kind === 'supabase' && rawRank > BOARD_LIMIT ? null : rawRank;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (!revealed && e.key === 'ArrowLeft') onPick('left');
      else if (!revealed && e.key === 'ArrowRight') onPick('right');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [revealed, onPick]);
  useEffect(() => { if (revealed && !ans!.correct) nextRef.current?.focus({ preventScroll: true }); }, [revealed, ans]);

  const card = (side: 'left' | 'right') => {
    const s = q[side];
    const state = !revealed ? '' : side === win ? ' win' : ' lose';
    const chosen = ans?.pick === side;
    const cls = `hl-card${state}${chosen ? (ans!.correct ? ' chosen-ok' : ' chosen-bad') : ''}`;
    return (
      <button type="button" className={cls} onClick={() => onPick(side)} disabled={revealed} aria-pressed={chosen}
        aria-label={revealed ? `${s.entity.name}: ${formatNumber(s.entry.v, q.set.decimals ?? 0)} ${q.set.unit}` : `${s.entity.name} daha fazla`}
        data-side={side} style={{ '--c1': s.entity.colors[0], '--c2': s.entity.colors[1] } as React.CSSProperties}>
        <span className="hl-glow" aria-hidden="true" />
        <Crest e={s.entity} />
        <span className="hl-name">{s.entity.name}</span>
        <span className="hl-sub">{s.entity.sub}</span>
        <span className="hl-value" data-testid={`value-${side}`}>
          {revealed ? <><b><CountUp to={s.entry.v} decimals={q.set.decimals ?? 0} run /></b><small>{q.set.unit}</small></> : <b className="hl-hidden">?</b>}
        </span>
        {revealed && s.entry.note && <span className="hl-note">{s.entry.note}</span>}
        {revealed && chosen && <span className={`hl-verdict ${ans!.correct ? 'ok' : 'bad'}`}>{ans!.correct ? '✓ Doğru' : '✗ Yanlış'}</span>}
        {!revealed && <span className="hl-cta">Bu daha fazla</span>}
      </button>
    );
  };

  return (
    <div className={`hl-play sk-play heat-${heatOf(g.streak)}${revealed ? (ans!.correct ? ' res-ok' : ' res-bad') : ''}`}>
      <StreakHud streak={g.streak} best={best} rank={rank} rankScope={!g.ranked ? 'antrenman' : useOnlineRank ? 'çevrimiçi' : 'bu cihaz'} record={record} />
      <p className="sk-meta muted">
        {g.player} · Soru {g.n}{!g.ranked && ' · Antrenman'}{cycle > 0 && ` · Havuzun ${formatNumber(poolSize, 0)} eşleşmesi bu oyunda tükendi; en son sorulanlar hariç yeniden karıştırıldı`}
      </p>

      <div key={g.n} className={`hl-round${leaving ? ' hl-leaving' : ''}`} data-testid="hl-round" data-n={g.n}>
      <section className="hl-question">
        <div className="badges">
          <span className={`badge hlg-${q.set.group}`}>{q.set.label}</span>
          <span className={`badge diff diff-${q.difficulty}`}>{DIFFICULTY_LABEL[q.difficulty]}</span>
        </div>
        <h2>{q.set.question}</h2>
      </section>

      <div className="hl-arena">
        {card('left')}
        <div className={`hl-vs${revealed ? ' done' : ''}`} aria-hidden="true"><span>VS</span></div>
        {card('right')}
      </div>

      {revealed ? (
        <section className={`panel hl-reveal${ans!.correct ? '' : ' sk-broken'}`} aria-live="polite">
          <p className={`hl-result ${ans!.correct ? 'ok' : 'bad'}`}>
            {ans!.correct ? `Doğru! Seri ${g.streak}` : `Seri bitti! Daha fazla olan: ${q[win].entity.name}`}
            <span className="muted"> · Fark: {formatNumber(Math.abs(q.left.entry.v - q.right.entry.v), q.set.decimals ?? 0)} {q.set.unit}</span>
          </p>
          <p className="hl-measure"><b>Ölçüm:</b> {q.set.measure}</p>
          <Sources q={q} />
          {ans!.correct
            ? <div className="hl-auto" aria-hidden="true"><span>Sonraki soru geliyor…</span><i style={{ '--d': `${AUTO_NEXT_MS}ms` } as React.CSSProperties} /></div>
            : <div className="row center"><button ref={nextRef} className="btn big danger" onClick={onEnd} data-testid="hl-next">Sonucu gör</button></div>}
        </section>
      ) : <p className="hint center-text">Rakamlar tahmininden sonra açıklanır.</p>}
      </div>
    </div>
  );
}

/* ------------------------------ Oyun sonu ------------------------------ */

const OUTCOME_MSG: Record<ShareOutcome, string> = {
  shared: 'Paylaşıldı.', 'shared-text': 'Sonuç metni paylaşıldı.',
  copied: 'Paylaşım desteklenmiyor; sonuç metni panoya kopyalandı.', cancelled: 'Paylaşım iptal edildi.',
  failed: 'Paylaşılamadı ve panoya kopyalanamadı.',
};

function StreakEnd({ end, store, online, today, onReplay, onBoard, onProfile, onHome }: {
  end: EndInfo; store: StreakStore; online: OnlineState; today: string; onReplay: () => void; onBoard: () => void; onProfile: () => void; onHome: () => void;
}) {
  const { game, newRecord, prevBest, log } = end;
  const prof = store.players[game.pkey];
  const best = game.ranked ? (prof?.best ?? game.streak) : Math.max(prevBest, game.streak);
  const players = Object.values(store.players);
  const allRows = useMemo(() => buildBoard(players, 'all', today), [store, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayRows = useMemo(() => buildBoard(players, 'day', today), [store, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const localRank = allRows.find((r) => r.key === game.pkey)?.rank ?? null;
  const dayRank = dayRows.find((r) => r.key === game.pkey)?.rank ?? null;
  const onlineRows = useMemo(() => buildBoard(online.rows, 'all', today), [online.rows, today]);
  const onlineRank = onlineMe(online) && online.submit === 'ok' ? onlineRows.find((r) => r.key === onlineMe(online))?.rank ?? null : null;
  const share: StreakShareData = { name: game.player, streak: game.streak, best, newRecord, rank: onlineRank ?? localRank, rankScope: onlineRank ? 'çevrimiçi tablo' : 'bu cihaz' };
  const img = useMemo(() => { try { return drawStreakCard(share)?.toDataURL('image/png') || ''; } catch { return ''; } }, [share.name, share.streak, share.best, share.newRecord, share.rank, share.rankScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const [msg, setMsg] = useState('');
  const w = game.wrong;
  const newBadges = game.ranked && prof ? BADGES.filter((b) => prof.badges[b] === game.at) : [];
  useEffect(() => { if (newRecord) { sfx.fanfare(); const t = setTimeout(confettiParty, 300); return () => clearTimeout(t); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="end hl-end sk-end">
      <section className={`sk-over${newRecord ? ' record' : ''}`} data-testid="streak-ended">
        {newRecord && <div className="confetti" aria-hidden="true">{Array.from({ length: 32 }, (_, i) => <i key={i} style={{ '--i': i, left: `${(i * 37) % 100}%`, animationDelay: `-${((i * 53) % 29) / 10}s`, animationDuration: `${2.2 + ((i * 17) % 13) / 10}s` } as React.CSSProperties} />)}</div>}
        <p className="sk-over-k">{game.ended === 'wrong' ? 'STREAK ENDED · SERİ BİTTİ!' : 'OYUN BİTTİ'}</p>
        <b className="sk-over-num" data-testid="final-streak"><Counter v={game.streak} ms={Math.min(1400, 300 + game.streak * 40)} /></b>
        <p className="sk-over-sub">DOĞRU CEVAP</p>
        <p className="sk-over-msg">{endMessage(game.streak)}</p>
        {newRecord && <p className="sk-newrec" role="status">🏆 YENİ KİŞİSEL REKOR!{prevBest > 0 && ` Önceki rekorun ${prevBest}’ti.`}</p>}
        {!game.ranked && <p className="notice">Antrenman oyunu: rekorlara ve liderlik tablosuna işlenmedi.</p>}
      </section>

      <section className="panel">
        <div className="hl-stats">
          <div><span className="muted">Kişisel rekorun</span><b className="gold-t" data-testid="end-best">{best}</b></div>
          <div><span className="muted">Bir sonraki hedefin</span><b>{best + 1}</b></div>
          <div><span className="muted">Sıralama · tüm zamanlar</span><b data-testid="end-rank">{game.ranked && localRank ? `${localRank}.` : '—'}</b><small className="muted">bu cihaz</small></div>
          <div><span className="muted">Sıralama · bugün</span><b>{game.ranked && dayRank ? `${dayRank}.` : '—'}</b><small className="muted">bu cihaz</small></div>
          {onlineWritable(online) && game.ranked && (
            <div><span className="muted">Çevrimiçi sıralama</span><b>{onlineRank ? `${onlineRank}.` : online.submit === 'pending' ? '…' : '—'}</b>
              <small className="muted">{online.submit === 'ok' ? 'kaydedildi' : online.submit === 'denied' ? 'yazma izni yok' : online.submit === 'error' ? 'kaydedilemedi' : online.submit === 'pending' ? 'kaydediliyor' : ''}</small></div>
          )}
        </div>
        {newBadges.length > 0 && <p className="notice">Yeni rozet: {newBadges.map((b) => `${b} Seri · ${BADGE_NAME[b]}`).join(', ')} 🏅</p>}
      </section>

      {w && (
        <section className="panel sk-wrong" data-testid="wrong-question">
          <h2>Serinin bittiği soru</h2>
          <p className="muted">Soru {log.length} · {w.setLabel}</p>
          <p className="sk-wq">{w.question}</p>
          <div className="hl-rr">
            <div className="picked bad"><span>Senin seçimin</span><b>{w.picked.name}</b><b className="nowrap">{formatNumber(w.picked.value, w.decimals)} {w.unit}</b></div>
            <div className="w"><span>Doğru cevap</span><b>{w.correct.name}</b><b className="nowrap">{formatNumber(w.correct.value, w.decimals)} {w.unit}</b></div>
          </div>
          <p className="hl-measure"><b>Ölçüm:</b> {w.measure}</p>
          <SourceLine s={w.source} />
        </section>
      )}

      <div className="row center gap wrap sk-end-actions">
        <button className="btn primary big" onClick={onReplay} data-testid="replay">Yeniden oyna 🔥</button>
        <button className="btn ghost big" onClick={onBoard}>Liderlik tablosu</button>
        <button className="btn ghost big" onClick={onProfile}>Profilim</button>
      </div>

      <section className="panel share" aria-label="Paylaşılabilir sonuç kartı">
        <div className="row between wrap"><h2>Sonuç kartı</h2><span className="muted small">Sorular ve cevaplar kartta yer almaz.</span></div>
        {img ? <img className="sk-card-img" src={img} alt={`Sonuç kartı: ${game.player}, ${game.streak} seri`} data-testid="hl-share-card" />
          : <div className="share-card" data-testid="hl-share-card"><p className="hl-sc-score">🔥 {game.streak}</p><p>{game.player}</p></div>}
        <div className="row center gap wrap">
          <button className="btn primary" onClick={async () => setMsg(OUTCOME_MSG[await shareStreak(share)])}>Sonucu paylaş</button>
          <button className="btn ghost" onClick={async () => setMsg((await copy(streakShareText(share))) ? 'Sonuç metni panoya kopyalandı.' : OUTCOME_MSG.failed)}>Metni kopyala</button>
          {img && <a className="btn ghost" href={img} download="seri-sonucu.png">Görseli indir</a>}
        </div>
        {msg && <p className="notice" role="status">{msg}</p>}
      </section>

      {log.length > 1 && (
        <section className="panel">
          <details>
            <summary><b>Bu oyundaki {log.length} soru</b></summary>
            <ol className="rounds hl-rounds">
              {log.map((a, i) => {
                const ws = correctSide(a.q); const d = a.q.set.decimals ?? 0;
                return (
                  <li key={a.q.id + i} className={`rrow ${a.correct ? 'ok' : 'bad'}`}>
                    <div className="rq"><span className="rnum">{i + 1}</span><span>{a.q.set.question}</span><span className="hl-mark">{a.correct ? '✓' : '✗'}</span></div>
                    <div className="hl-rr">
                      {(['left', 'right'] as const).map((s) => (
                        <div key={s} className={`${ws === s ? 'w' : ''}${a.pick === s ? ' picked' : ''}`}>
                          <span>{a.q[s].entity.name}{a.pick === s && <small className="muted"> (seçimin)</small>}</span>
                          <b className="nowrap">{formatNumber(a.q[s].entry.v, d)} {a.q.set.unit}</b>
                        </div>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
          </details>
        </section>
      )}
      <div className="row center"><button className="link-btn" onClick={onHome}>Ana menüye dön</button></div>
    </div>
  );
}

/* ------------------------------ Liderlik tablosu ------------------------------ */

function Leaderboard({ players, online, currentKey, today }: { players: PlayerProfile[]; online: OnlineState; currentKey: string; today: string }) {
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [src, setSrc] = useState<'local' | 'online'>(online.conn ? 'online' : 'local');
  useEffect(() => { if (online.conn) setSrc('online'); }, [online.conn]);
  const isOnline = src === 'online';
  const meKey = isOnline ? onlineMe(online) : currentKey;
  const rows = useMemo(() => topWithMe(buildBoard(isOnline ? online.rows : players, filter, today), meKey, BOARD_LIMIT), [isOnline, online.rows, players, filter, today, meKey]);

  return (
    <section className="panel sk-board" data-testid="leaderboard">
      <div className="sk-board-head">
        <div>
          <p className="kicker">Hangisi Daha Fazla? · Seri Ligi</p>
          <h2>Liderlik tablosu</h2>
        </div>
        <div className="seg sm" role="radiogroup" aria-label="Tablo kaynağı">
          <button role="radio" aria-checked={!isOnline} className={!isOnline ? 'on' : ''} onClick={() => setSrc('local')}>Bu cihaz</button>
          <button role="radio" aria-checked={isOnline} className={isOnline ? 'on' : ''} onClick={() => setSrc('online')}>Çevrimiçi</button>
        </div>
      </div>
      <div className="seg sk-filter" role="radiogroup" aria-label="Zaman aralığı">
        {(['day', 'week', 'all'] as BoardFilter[]).map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} data-testid={`filter-${f}`}>{FILTER_LABEL[f]}</button>
        ))}
      </div>
      <p className="hint">
        {filter === 'day' ? `Bugün (${formatDayTr(today, false)}, TSİ) yapılan en yüksek seriler.` : filter === 'week' ? `Bu hafta (Pazartesi ${formatDayTr(weekStart(today), false)}’ten bu yana) yapılan en yüksek seriler.` : 'Tüm zamanların en yüksek serileri.'}
        {' '}Eşit seriler aynı sırayı paylaşır. Yalnızca resmî (tüm kategoriler) oyunlar sayılır.
      </p>

      {isOnline && <OnlineNote online={online} />}

      {(!isOnline || online.status === 'ready') && (rows.length === 0 ? (
        <p className="muted sk-empty">{isOnline ? 'Çevrimiçi tabloda bu dönem için henüz sonuç yok. İlk rekoru sen yaz!' : 'Bu dönem için bu cihazda henüz oyun yok.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="sk-lb">
            <thead><tr><th className="num">Sıra</th><th>Oyuncu</th><th className="num">En yüksek seri</th><th className="num">Oyun</th><th>Son rekor tarihi</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={`${r.rank <= 3 ? `top top${r.rank}` : ''}${r.key === meKey ? ' me' : ''}`} data-testid="lb-row">
                  <td className="num"><span className="sk-rank">{r.rank}</span></td>
                  <td className="sk-pname"><PlayerCell name={r.name} avatar={r.avatar} team={r.team} look={r.look} online={isOnline} me={r.key === meKey} /></td>
                  <td className="num"><b className="sk-lbstreak">{r.streak}</b></td>
                  <td className="num">{r.games}</td>
                  <td className="nowrap">{fmtDate(r.at)}</td>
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

function OnlineNote({ online }: { online: OnlineState }) {
  if (online.status === 'off') return <p className="notice warn">{supabaseEnabled ? 'Çevrimiçi tablo şu an kullanılamıyor.' : 'Çevrimiçi tablo bu görünümde kullanılamıyor. Oyun claude.ai’daki paylaşılan bağlantıdan, oturum açılmış olarak açıldığında sunucudaki ortak tabloya bağlanır.'} Şu an yalnızca “Bu cihaz” tablosu çalışıyor; sahte veya örnek global veri gösterilmez.</p>;
  if (online.status === 'error') return <p className="notice warn">Çevrimiçi tabloya şu an ulaşılamıyor. Sonra tekrar dene.</p>;
  if (online.status === 'connecting' && !online.conn) return <p className="muted">Çevrimiçi tabloya bağlanılıyor…</p>;
  return (
    <>
      {online.slow && <p className="notice warn">Çevrimiçi veriler henüz doğrulanamadı; gösterilenler güncel olmayabilir.</p>}
      {online.conn?.kind === 'supabase' && !online.conn.uid && (
        <div className="notice lb-signin"><span>Skorlarını bu tabloya yazdırmak için giriş yap (e-posta ya da Google). Giriş yapmadan oynadığın oyunlar bu cihazda saklanır.</span><SignInInline /></div>
      )}
      {online.conn?.uid && !onlineWritable(online) && <p className="notice warn">Bu hesapla tabloyu görüntüleyebilirsin ama sonuç gönderemezsin (yalnızca görüntüleme izni). Sonuçların bu cihazda saklanmaya devam eder.</p>}
      <p className="hint">{online.conn?.kind === 'supabase'
        ? `Çevrimiçi tablo sunucuda saklanır ve oyunu açan herkes aynı tabloyu görür. Her hesap tek satırdır ve hesabındaki adla görünür; ilk ${BOARD_LIMIT} sıra listelenir.`
        : 'Çevrimiçi tablo sunucuda saklanır ve oyunu açan herkes aynı tabloyu görür. Her Claude hesabı tek satırdır; son kullandığın kullanıcı adıyla görünür.'}</p>
    </>
  );
}

/* ------------------------------ Profil ------------------------------ */

function Profile({ store, current, legacyCount, today, onSelect, onDelete }: {
  store: StreakStore; current: string; legacyCount: number; today: string; onSelect: (name: string) => void; onDelete: (key: string) => void;
}) {
  const list = Object.values(store.players).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const [sel, setSel] = useState(store.players[current] ? current : list[0]?.key ?? '');
  const [confirmDel, setConfirmDel] = useState(false);
  const p = store.players[sel];
  const sum = summarizeProfile(p, today);
  const games = store.games.filter((g) => g.pkey === sel).slice(0, 10);
  const dayP = p ? periodStat(p, 'day', today) : null;
  const weekP = p ? periodStat(p, 'week', today) : null;

  if (!list.length) return <section className="panel"><h2>Profil</h2><p className="muted">Henüz resmî oyun yok. İlk serini başlat; istatistiklerin burada birikir.</p>{legacyCount > 0 && <p className="hint">Eski 10 soruluk modda oynadığın {legacyCount} oyun kaydı silinmedi; puan sistemi farklı olduğu için seri tablosuna katılmaz.</p>}</section>;

  return (
    <>
      <section className="panel" data-testid="profile">
        <div className="chips" aria-label="Oyuncu seç">
          {list.map((x) => <button key={x.key} className={`chip${x.key === sel ? ' on' : ''}`} aria-pressed={x.key === sel} onClick={() => { setSel(x.key); setConfirmDel(false); }}>{x.name}</button>)}
        </div>
        {p && (
          <>
            <div className="row between wrap sk-prof-head">
              <h2>{p.name}</h2>
              {p.key !== current ? <button className="btn ghost sm" onClick={() => onSelect(p.name)}>Bu adla oyna</button> : <span className="badge">Aktif oyuncu</span>}
            </div>
            <div className="hl-stats">
              <div><span className="muted">Kişisel en yüksek seri</span><b className="gold-t" data-testid="prof-best">{sum.best}</b></div>
              <div><span className="muted">Son oyundaki seri</span><b data-testid="prof-last">{sum.last}</b></div>
              <div><span className="muted">Toplam oyun</span><b data-testid="prof-games">{sum.games}</b></div>
              <div><span className="muted">Ortalama seri</span><b>{formatNumber(sum.avg, 1)}</b></div>
              <div><span className="muted">Toplam doğru cevap</span><b data-testid="prof-correct">{sum.totalCorrect}</b></div>
            </div>
            <h3 className="hl-h3">Rekorlar</h3>
            <div className="hl-stats">
              <div><span className="muted">Bugün</span><b>{dayP ? dayP.streak : '—'}</b><small className="muted">{dayP ? `${dayP.games} oyun` : 'oyun yok'}</small></div>
              <div><span className="muted">Bu hafta</span><b>{weekP ? weekP.streak : '—'}</b><small className="muted">{weekP ? `${weekP.games} oyun` : 'oyun yok'}</small></div>
              <div><span className="muted">Tüm zamanlar</span><b className="gold-t">{p.best}</b><small className="muted">{fmtDate(p.bestAt)}</small></div>
            </div>
            <h3 className="hl-h3">Seri başarıları</h3>
            <div className="sk-badges">
              {BADGES.map((b) => {
                const at = p.badges[b];
                return (
                  <div key={b} className={`sk-badge${at ? ' on' : ''} b${b}`} data-testid={`badge-${b}`} aria-label={`${b} seri rozeti ${at ? 'kazanıldı' : 'kilitli'}`}>
                    <span className="sk-medal">{at ? b : '🔒'}</span>
                    <b>{b} Seri</b><small>{BADGE_NAME[b]}</small>
                    <small className="muted">{at ? fmtDate(at) : `${Math.max(0, b - p.best)} eksik`}</small>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
      {p && (
        <section className="panel">
          <h2>Son oyunlar</h2>
          {games.length === 0 ? <p className="muted">Kayıt yok.</p> : (
            <ul className="history hl-history">
              {games.map((g) => (
                <li key={g.id}>
                  <span className="h-date">{fmtDate(g.at, true)}</span>
                  <span className="h-score">🔥 {g.streak}</span>
                  <span className="muted h-rounds">{g.ranked ? '' : 'Antrenman · '}{g.ended === 'quit' ? 'Oyundan çıkıldı' : g.wrong ? `Takıldığı soru: ${g.wrong.picked.name} – ${g.wrong.correct.name} (${g.wrong.setLabel})` : ''}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="row end">
            {confirmDel ? <><span className="muted small">{p.name} profili ve geçmişi silinsin mi?</span><button className="btn danger sm" onClick={() => { onDelete(p.key); setConfirmDel(false); setSel(''); }}>Evet, sil</button><button className="btn ghost sm" onClick={() => setConfirmDel(false)}>Vazgeç</button></>
              : <button className="btn ghost sm" onClick={() => setConfirmDel(true)}>Profili sil</button>}
          </div>
          {legacyCount > 0 && <p className="hint">Eski 10 soruluk modda oynanan {legacyCount} oyun kaydı silinmedi; puan sistemi farklı olduğu için seri tablosuna katılmaz.</p>}
        </section>
      )}
    </>
  );
}
