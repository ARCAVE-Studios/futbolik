/**
 * Kariyer Yolu modu.
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, kulüp arması veya forma görseli YOKTUR; yalnızca metin ve kartlar.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEconomy } from '../contexts/EconomyContext';
import { scoreOutcome } from '../lib/economy';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { Counter } from './common';
import { CAREER_AS_OF, CAREER_PLAYERS, CAREER_COUNTS } from '../data/careerPath';
import { getPool, POOL_INFO } from '../data/players/pool';
import { judgeGuess, suggestionMeta } from '../lib/mysteryGuess';
import {
  GAME_SIZE, LEVEL_LABEL, MAX_SCORE, MIXED_SPLIT, applyGuess, dailyNumber, dailyPlayer, dailyShareText, gameShareText,
  newRound, pickGame, pointsFor, roundSummary, skip, squares, summarize,
  type CareerLevel, type CareerPlayer, type RoundState, type RoundSummary,
} from '../lib/career';
import { bestScore, dailyStats, loadCareer, markSeen, recordDaily, recordGame, setLevel as saveLevel, type CareerStore } from '../data/careerStore';
import { addDays, formatDayTr, istanbulDateKey, msUntilNextDay, formatCountdown } from '../lib/daily';
import { copy, type ShareOutcome } from '../lib/share';
import { DIFFICULTY_LABEL } from '../types';

const LEVELS: CareerLevel[] = ['easy', 'medium', 'hard', 'mixed'];
const wikiUrl = (t: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`;
const prevDay = (k: string) => addDays(k, -1);

type View = 'home' | 'play' | 'end' | 'daily';
type Tab = 'daily' | 'play' | 'rules';

interface Game { level: CareerLevel; list: CareerPlayer[]; index: number; round: RoundState; done: RoundSummary[] }
interface EndInfo { done: RoundSummary[]; level: CareerLevel; prevBest: number; newRecord: boolean }

export function CareerPath({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  const { award } = useEconomy();
  const [store, setStore] = useState<CareerStore>(loadCareer);
  const [view, setView] = useState<View>('home');
  const [tab, setTab] = useState<Tab>('daily');
  const [level, setLevel] = useState<CareerLevel>(store.level || 'mixed');
  const [game, setGame] = useState<Game | null>(null);
  const [end, setEnd] = useState<EndInfo | null>(null);
  const [today, setToday] = useState(istanbulDateKey);
  const [daily, setDaily] = useState<RoundState | null>(null);
  const dailyP = useMemo(() => dailyPlayer(today, CAREER_PLAYERS), [today]);
  const todayRec = store.daily.find((d) => d.date === today) || null;

  useEffect(() => { const t = setInterval(() => setToday(istanbulDateKey()), 1000); return () => clearInterval(t); }, []);
  const active = (view === 'play' && !!game) || (view === 'daily' && !!daily && daily.status === 'playing');
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view, game?.index, tab]);
  // Arama dizinini arka planda hazırla
  useEffect(() => { const t = setTimeout(() => getPool(), 400); return () => clearTimeout(t); }, []);

  const start = () => {
    saveLevel(level);
    const s = loadCareer();
    const list = pickGame(CAREER_PLAYERS, level, s.recent);
    setStore(markSeen(list.map((p) => p.qid)));
    setGame({ level, list, index: 0, round: newRound(list[0]), done: [] });
    setEnd(null);
    setView('play');
    sfx.start();
  };

  const finish = (g: Game) => {
    const sum = summarize(g.done);
    const r = recordGame({ id: `${Date.now()}`, level: g.level, score: sum.total, correct: sum.correct, at: new Date().toISOString() });
    setStore(r.store);
    award(scoreOutcome(sum.total, MAX_SCORE));
    setEnd({ done: g.done, level: g.level, prevBest: r.prevBest, newRecord: r.newRecord });
    setGame(null);
    setView('end');
  };

  const startDaily = () => { setDaily(newRound(dailyP)); setView('daily'); };
  const dailyChange = (r: RoundState) => {
    setDaily(r);
    if (r.status !== 'playing') {
      const res = recordDaily({ date: today, qid: r.qid, foundAt: r.foundAt, total: r.total, marks: r.marks, at: new Date().toISOString() });
      setStore(res.store);
      award(r.status === 'won' ? 'win' : 'lose');
    }
  };

  if (view === 'play' && game) {
    const p = game.list[game.index];
    const next = () => {
      const done = [...game.done, roundSummary(game.round, p.name)];
      if (game.index + 1 >= game.list.length) { finish({ ...game, done }); return; }
      sfx.next();
      setGame({ ...game, done, index: game.index + 1, round: newRound(game.list[game.index + 1]) });
    };
    const total = game.done.reduce((s, x) => s + x.points, 0) + game.round.points;
    return (
      <div className="gf kp">
        <div className="gf-hud kp-hud" aria-label="Oyun durumu">
          <div><span>Futbolcu</span><b data-testid="kp-index">{game.index + 1}/{game.list.length}</b></div>
          <div><span>Puan</span><b data-testid="kp-total">{total}</b></div>
          <div><span>Bu ipucu</span><b className="gf-worth">{game.round.status === 'playing' ? `${pointsFor(game.round.clue)} p` : '—'}</b></div>
        </div>
        <div className="gf-progress" aria-hidden="true">
          {game.list.map((x, i) => {
            const d = game.done[i];
            const cls = d ? (d.foundAt !== null ? 'ok' : 'bad') : i === game.index ? (game.round.status === 'won' ? 'ok' : game.round.status === 'lost' ? 'bad' : 'cur') : '';
            return <span key={x.qid} className={cls} />;
          })}
        </div>
        <Board key={p.qid} p={p} r={game.round} onChange={(round) => setGame({ ...game, round })} badge={`${DIFFICULTY_LABEL[p.level]} · ${LEVEL_LABEL[game.level]} oyun`}>
          <div className="row center"><button className="btn primary big" onClick={next} data-testid="kp-next" autoFocus>{game.index + 1 >= game.list.length ? 'Sonuçları gör' : 'Sonraki futbolcu →'}</button></div>
        </Board>
      </div>
    );
  }

  if (view === 'daily' && daily) {
    return (
      <div className="gf kp">
        <Board p={dailyP} r={daily} onChange={dailyChange} badge={`Günün Kariyer Yolu #${dailyNumber(today)} · ${formatDayTr(today, false)}`}>
          <DailyShare r={daily} today={today} store={store} />
          <div className="row wrap center gf-endbtns">
            <button className="btn primary big" onClick={() => { setDaily(null); setTab('play'); setView('home'); }}>10 futbolculuk oyuna geç</button>
            <button className="btn ghost big" onClick={() => { setDaily(null); setTab('daily'); setView('home'); }}>Mod ana ekranı</button>
          </div>
        </Board>
      </div>
    );
  }

  if (view === 'end' && end) return <CareerEnd end={end} store={store} onReplay={start} onHome={() => { setTab('play'); setView('home'); }} />;

  return (
    <div className="gf kp">
      <section className="panel gf-hero kp-hero">
        <div className="gf-hero-text">
          <p className="kicker">Yeni mod · Kulüp kulüp ipucu</p>
          <h1>Kariyer Yolu</h1>
          <p className="lede">Futbolcunun oynadığı kulüpler tek tek açılır: en az bilinen kulüp önce, en ünlüsü en son. Ne kadar az kulüpte bilirsen o kadar çok puan. Sonucunu cevabı ele vermeden paylaş.</p>
          <ul className="facts">
            <li><b>{CAREER_PLAYERS.length.toLocaleString('tr-TR')}</b> futbolcu</li>
            <li><b>{CAREER_PLAYERS.reduce((s, p) => s + p.clues.length, 0).toLocaleString('tr-TR')}</b> kulüp ipucu</li>
            <li><b>Her gün</b> yeni bir futbolcu</li>
          </ul>
        </div>
        <ol className="kp-path-art" aria-hidden="true"><li>?</li><li>?</li><li>?</li><li>★</li></ol>
      </section>

      <div className="sk-tabs seg" role="tablist" aria-label="Kariyer Yolu bölümleri">
        {([['daily', 'Günün Kariyer Yolu'], ['play', '10 futbolcu'], ['rules', 'Kurallar ve kaynaklar']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)} data-testid={`kp-tab-${t}`}>{l}</button>
        ))}
      </div>

      {tab === 'daily' && (
        <section className="panel kp-daily">
          <p className="kicker">#{dailyNumber(today)} · {formatDayTr(today)}</p>
          <h2>Günün futbolcusu</h2>
          <p className="muted">Herkese aynı futbolcu gelir, her gün 00.00'da (Türkiye saati) yenilenir. Günde bir resmî sonuç kaydedilir.</p>
          {todayRec ? (
            <>
              <p className="kp-big">{todayRec.foundAt !== null ? `${todayRec.foundAt + 1}/${todayRec.total} ipucunda bildin!` : `Bugün bulamadın (${todayRec.total} kulüp).`}</p>
              <p className="kp-squares">{squares(todayRec)}</p>
              <DailyShare r={todayRec} today={today} store={store} hideHead />
            </>
          ) : (
            <div className="row center"><button className="btn primary big" onClick={startDaily} data-testid="kp-daily-start">Bugünün Kariyer Yolu’nu oyna</button></div>
          )}
          <DailyStatsView store={store} today={today} />
        </section>
      )}

      {tab === 'play' && (
        <form className="panel setup" onSubmit={(e) => { e.preventDefault(); start(); }}>
          <fieldset className="field">
            <legend>Zorluk</legend>
            <div className="seg gf-levels" role="radiogroup" aria-label="Zorluk">
              {LEVELS.map((l) => (
                <button type="button" key={l} role="radio" aria-checked={level === l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)} data-testid={`kp-level-${l}`}>
                  {LEVEL_LABEL[l]} <small>{l === 'mixed' ? CAREER_PLAYERS.length : CAREER_COUNTS[l]}</small>
                </button>
              ))}
            </div>
            <span className="hint">
              {level === 'mixed' ? `Karışık: ${MIXED_SPLIT.easy} kolay, ${MIXED_SPLIT.medium} orta, ${MIXED_SPLIT.hard} zor futbolcu.` : `${LEVEL_LABEL[level]} seviyeden ${GAME_SIZE} futbolcu.`}
              {' '}Zorluk, futbolcunun kaç dilde Wikipedia maddesi olduğuna göre belirlenir. Son oyunlarında gelenler mümkün olduğunca tekrar gelmez.
            </span>
          </fieldset>
          <div className="start-foot">
            <p className="muted">{store.games.length ? <>Rekorun: <b>{bestScore(store.games)}/{MAX_SCORE}</b> · {store.games.length} oyun</> : 'İlk oyununu oyna, rekorunu kaydet.'}</p>
            <button type="submit" className="btn primary big" data-testid="kp-start">Oyuna başla</button>
          </div>
        </form>
      )}

      {tab === 'rules' && <Rules />}
    </div>
  );
}

/* ------------------------------ Oyun tahtası ------------------------------ */

function Board({ p, r, onChange, badge, children }: { p: CareerPlayer; r: RoundState; onChange: (r: RoundState) => void; badge: string; children?: React.ReactNode }) {
  const pool = useMemo(() => getPool(), []);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [picked, setPicked] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ kind: 'bad' | 'warn' | 'skip'; msg: string; id: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const over = r.status !== 'playing';
  const sugg = useMemo(() => (open ? pool.search.query(text, 7) : []), [text, open, pool]);
  const answer = useMemo(() => ({ qid: p.qid, name: p.name, aliases: [] as string[] }), [p]);

  useEffect(() => { if (!over) inputRef.current?.focus({ preventScroll: true }); }, [r.clue, over]);

  const reset = () => { setText(''); setOpen(false); setHi(-1); setPicked(null); };
  const submit = (value = text) => {
    if (over) return;
    const m = judgeGuess(value, answer, pool, picked);
    if (m.kind === 'empty') { setFlash({ kind: 'warn', msg: 'Önce bir futbolcu adı yaz.', id: Date.now() }); return; }
    if (m.kind === 'ambiguous') { setFlash({ kind: 'warn', msg: `“${value.trim()}” birden fazla futbolcuya uyuyor (${m.options.join('; ')}). Listeden seç; hakkın gitmedi.`, id: Date.now() }); return; }
    const correct = m.kind === 'correct';
    const shown = m.kind === 'wrong' ? m.shown : p.name;
    const next = applyGuess(r, shown, correct);
    if (correct) { (r.clue === 0 ? sfx.perfect : sfx.correct)(); const f = inputRef.current?.closest('form'); setTimeout(() => confettiBurst(f, r.clue === 0 ? 70 : 44), 60); }
    else { sfx.wrong(); pulseClass(inputRef.current?.closest('form'), 'fx-shake', 520); }
    setFlash(correct ? null : { kind: 'bad', msg: next.status === 'lost' ? `Yanlış: ${shown} değil. Kulüpler bitti.` : `Yanlış: ${shown} değil. ${next.clue + 1}. kulüp açıldı.`, id: Date.now() });
    reset();
    onChange(next);
  };
  const doSkip = () => {
    if (over) return;
    const next = skip(r);
    sfx.reveal();
    setFlash(next.status === 'lost' ? null : { kind: 'skip', msg: `${next.clue + 1}. kulüp açıldı. Artık en fazla ${pointsFor(next.clue)} puan.`, id: Date.now() });
    reset();
    onChange(next);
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

  return (
    <div className={r.status === 'won' ? 'res-ok' : r.status === 'lost' ? 'res-bad' : ''}>
      <section className="gf-question">
        <div className="badges"><span className="badge">{badge}</span></div>
        <h2 className="gf-title">{over ? (r.status === 'won' ? 'BULDUN!' : 'KİMLİK AÇIKLANDI') : 'BU KARİYER KİMİN?'}</h2>
        <p className="muted kp-sub">{p.clues.length} kulüp · en az bilinen kulüpten en ünlüsüne</p>
      </section>

      <ol className="kp-path" aria-label="Kulüpler">
        {p.clues.map((c, i) => {
          const unlocked = i <= r.clue || over;
          const mark = r.marks[i];
          return (
            <li key={i} className={`kp-step${unlocked ? ' open' : ' locked'}${i === r.clue && !over ? ' current' : ''}${mark ? ` m-${mark}` : ''}`} data-testid={`kp-clue-${i + 1}`}>
              <span className="kp-num">{i + 1}</span>
              {unlocked ? (
                <div className="kp-club">
                  <b>{c.club}</b>
                  <span className="muted">{c.years || 'yıl bilgisi yok'}{c.loan ? ' · kiralık' : ''}</span>
                  {mark === 'wrong' && <span className="gf-wrong">✗ {r.guesses.find((g) => g.clue === i)?.text}</span>}
                  {mark === 'hit' && <span className="gf-hit">✓ {pointsFor(i)} puan</span>}
                </div>
              ) : <div className="kp-club kp-locked"><span>Kilitli kulüp · {pointsFor(i)} puan</span></div>}
            </li>
          );
        })}
      </ol>

      {flash && !over && <p key={flash.id} className={`gf-flash ${flash.kind}`} role="status">{flash.msg}</p>}

      {!over ? (
        <form className="panel gf-guess" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
          <label htmlFor="kp-input" className="gf-label">Tahminin ({r.clue + 1}. kulüp · tek hak · {pointsFor(r.clue)} puan)</label>
          <div className="gf-input-wrap">
            <input id="kp-input" ref={inputRef} value={text} placeholder="Futbolcunun adını yaz…" maxLength={60}
              role="combobox" aria-expanded={open && sugg.length > 0} aria-controls="kp-sugg" aria-autocomplete="list"
              aria-activedescendant={hi >= 0 ? `kp-s-${hi}` : undefined}
              onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); setHi(-1); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} data-testid="kp-input" />
            {open && sugg.length > 0 && (
              <ul id="kp-sugg" className="gf-sugg" role="listbox">
                {sugg.map((s, i) => (
                  <li key={s.player.id} id={`kp-s-${i}`} role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''} data-qid={s.player.id}
                    onMouseDown={(e) => { e.preventDefault(); setText(s.player.name); setPicked(s.player.id); setOpen(false); setHi(-1); inputRef.current?.focus(); }}>
                    <span className="gf-sg-name">{s.player.name}</span><span className="gf-sg-meta">{suggestionMeta(s.player, pool)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="gf-actions">
            <button type="submit" className="btn primary big" data-testid="kp-guess" disabled={!text.trim()}>Tahmin Et</button>
            <button type="button" className="btn ghost big" onClick={doSkip} data-testid="kp-skip">{r.clue >= r.total - 1 ? 'Pes et, kimliği göster' : 'Yeni kulüp aç'}</button>
          </div>
          <p className="hint">{POOL_INFO.players.toLocaleString('tr-TR')} futbolcu arasında arar. Türkçe karakter gerekmez. Aynı adı taşıyan birden fazla futbolcu varsa listeden seç.</p>
        </form>
      ) : (
        <section className={`panel gf-reveal ${r.status === 'won' ? 'ok' : 'bad'}`} aria-live="polite" data-testid="kp-revealed">
          <p className="gf-verdict">{r.status === 'won' ? `Doğru! ${(r.foundAt as number) + 1}/${r.total} ipucunda buldun · +${r.points} puan` : 'Bulamadın · 0 puan'}</p>
          <h3 className="gf-name" lang="en" data-testid="kp-answer">{p.name}</h3>
          <p className="kp-squares">{squares(r)}</p>
          <div className="gf-sources"><span>Kaynak:</span><a href={wikiUrl(p.wiki)} target="_blank" rel="noopener noreferrer">Wikipedia (EN) bilgi kutusu</a><span className="muted">· {formatDayTr(CAREER_AS_OF, false)} itibarıyla</span></div>
          {children}
        </section>
      )}
    </div>
  );
}

/* ------------------------------ Günlük paylaşım + istatistik ------------------------------ */

async function shareText(text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ text, title: 'Kariyer Yolu' }); return 'shared-text'; } catch (e) { if ((e as Error)?.name === 'AbortError') return 'cancelled'; }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}

const SHARE_MSG: Record<ShareOutcome, string> = { copied: 'Panoya kopyalandı.', shared: 'Paylaşıldı.', 'shared-text': 'Paylaşıldı.', cancelled: 'Paylaşım iptal edildi.', failed: 'Paylaşılamadı; metni elle kopyalayabilirsin.' };

function DailyShare({ r, today, store }: { r: Pick<RoundState, 'marks' | 'total' | 'foundAt'>; today: string; store: CareerStore; hideHead?: boolean }) {
  const [out, setOut] = useState<ShareOutcome | null>(null);
  const [left, setLeft] = useState(msUntilNextDay());
  useEffect(() => { const t = setInterval(() => setLeft(msUntilNextDay()), 1000); return () => clearInterval(t); }, []);
  const rec = store.daily.find((d) => d.date === today);
  const text = dailyShareText(rec || r, today);
  return (
    <div className="gf-share kp-share">
      <pre className="gf-sharetext" data-testid="kp-sharetext">{text}</pre>
      <div className="row wrap center">
        <button className="btn primary" onClick={async () => setOut(await shareText(text))} data-testid="kp-share">Sonucu paylaş</button>
        <button className="btn ghost" onClick={async () => setOut((await copy(text)) ? 'copied' : 'failed')}>Metni kopyala</button>
      </div>
      {out && <p className="hint center-text" role="status">{SHARE_MSG[out]}</p>}
      <p className="hint center-text">Yeni futbolcuya kalan süre: <b>{formatCountdown(left)}</b></p>
    </div>
  );
}

function DailyStatsView({ store, today }: { store: CareerStore; today: string }) {
  const s = dailyStats(store.daily, today, prevDay);
  if (!s.played) return null;
  const maxD = Math.max(1, ...s.dist);
  return (
    <div className="kp-stats">
      <div className="hl-stats">
        <div><span className="muted">Oynanan gün</span><b>{s.played}</b></div>
        <div><span className="muted">Bilinen</span><b>%{Math.round((s.won / s.played) * 100)}</b></div>
        <div><span className="muted">Seri</span><b>{s.streak}</b></div>
      </div>
      <h3 className="hl-h3">Kaçıncı kulüpte bildin?</h3>
      <ol className="kp-dist">
        {s.dist.map((n, i) => <li key={i}><span>{i + 1}</span><i style={{ width: `${Math.max(6, (n / maxD) * 100)}%` }}>{n}</i></li>)}
      </ol>
    </div>
  );
}

/* ------------------------------ Oyun sonu ------------------------------ */

function CareerEnd({ end, store, onReplay, onHome }: { end: EndInfo; store: CareerStore; onReplay: () => void; onHome: () => void }) {
  const s = summarize(end.done);
  const [out, setOut] = useState<ShareOutcome | null>(null);
  const text = gameShareText(end.done, LEVEL_LABEL[end.level]);
  const best = Math.max(end.prevBest, s.total);
  useEffect(() => { if (end.newRecord) sfx.fanfare(); else sfx.win(); if (end.newRecord || s.correct * 2 >= end.done.length) { const t = setTimeout(confettiParty, 300); return () => clearTimeout(t); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="gf gf-end kp">
      <section className={`panel gf-end-hero${end.newRecord ? ' record' : ''}`}>
        <p className="kicker">Kariyer Yolu · {LEVEL_LABEL[end.level]}</p>
        <h1 className="gf-endscore"><b data-testid="kp-final"><Counter v={s.total} /></b><span>/{s.max}</span></h1>
        <p className="lede">{s.correct}/{end.done.length} futbolcuyu bildin.{s.avgClue !== null ? ` Ortalama ${s.avgClue.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}. kulüpte.` : ''}</p>
        {end.newRecord && <p className="gf-record">YENİ KİŞİSEL REKOR! (önceki: {end.prevBest})</p>}
        <p className="muted">Kişisel rekorun: {best} · {store.games.length} oyun</p>
      </section>
      <section className="panel">
        <h3 className="hl-h3">Futbolcular</h3>
        <ol className="gf-recap">
          {end.done.map((d) => (
            <li key={d.qid} className={d.foundAt !== null ? 'ok' : 'bad'}>
              <span className="gf-recap-name">{d.name}</span>
              <span className="muted">{d.foundAt !== null ? `${d.foundAt + 1}/${d.total}` : `X/${d.total}`}</span>
              <b>+{d.points}</b>
            </li>
          ))}
        </ol>
      </section>
      <section className="panel gf-share">
        <pre className="gf-sharetext" data-testid="kp-game-sharetext">{text}</pre>
        <div className="row wrap center">
          <button className="btn primary" onClick={async () => setOut(await shareText(text))}>Sonucu paylaş</button>
          <button className="btn ghost" onClick={async () => setOut((await copy(text)) ? 'copied' : 'failed')}>Metni kopyala</button>
        </div>
        {out && <p className="hint center-text" role="status">{SHARE_MSG[out]}</p>}
      </section>
      <div className="row wrap center gf-endbtns">
        <button className="btn primary big" onClick={onReplay} data-testid="kp-replay">Yeni oyun</button>
        <button className="btn ghost big" onClick={onHome}>Mod ana ekranı</button>
      </div>
    </div>
  );
}

/* ------------------------------ Kurallar ------------------------------ */

function Rules() {
  return (
    <section className="panel how">
      <h2>Nasıl oynanır?</h2>
      <ol>
        <li>Futbolcunun A takımda oynadığı kulüpler tek tek açılır. İlk açılan, en az bilinen kulüptür; en ünlü kulüp en son gelir.</li>
        <li>Her kulüpte tek tahmin hakkın var. Yanlışsa sıradaki kulüp açılır. Emin değilsen <b>Yeni kulüp aç</b> ile ilerleyebilirsin.</li>
        <li>Puan: 1. kulüpte 5, 2.'de 4, 3.'te 3, 4.'te 2, sonrasında 1, bulunamazsa 0. 10 futbolculuk oyunda en fazla {MAX_SCORE} puan.</li>
        <li>Paylaşım kartında 🟥 yanlış tahmin, ⬛ atlanan kulüp, 🟩 bulduğun kulüp, ⬜ açılmayan kulüp demektir. Cevap yazmaz.</li>
      </ol>
      <h2>Veri ve kaynaklar</h2>
      <ol>
        <li>Kulüpler ve yıllar, her futbolcunun İngilizce Wikipedia maddesindeki bilgi kutusundan (A takım kariyeri) alındı; altyapı takımları dahil değildir. Veri tarihi: {formatDayTr(CAREER_AS_OF, false)}.</li>
        <li>Aynı kulübe birden fazla dönem varsa tek ipucunda birleşir; yalnızca kiralık oynanan kulüpler “kiralık” olarak işaretlenir.</li>
        <li>Kulübün tanınırlığı, Wikidata'da kaç dilde Wikipedia maddesi olduğuna göre ölçülür; sıralama buna göre yapılır.</li>
        <li>Yalnızca en az 4 farklı kulübü olan futbolcular sorulur. Wikidata'nın kulüp kayıtlarında hatalar görüldüğü için kulüp listesi Wikidata'dan değil, bilgi kutusundan alınır.</li>
        <li>Transfermarkt'tan veri alınmadı. Bu modda hiçbir futbolcu fotoğrafı, avatarı, silüeti, kulüp arması veya forma görseli kullanılmaz.</li>
      </ol>
    </section>
  );
}
