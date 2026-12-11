/**
 * 2 kişilik düello modları: "2 Takım, 1 Futbolcu" ve "1 Takım, 1 Milliyet, 1 Futbolcu".
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, kulüp arması veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 *
 * Bu bileşen yalnızca bir DuelSession'ı gösterir ve oyuncu niyetlerini ona iletir. Oyun kuralları src/lib/duel/engine.ts,
 * veri tabanı bağlantısı src/lib/duel/world.ts içindedir. Bugün oturum yerel (aynı cihazda iki oyuncu).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { Digit } from './common';
import { getPool, POOL_INFO } from '../data/players/pool';
import { LEAGUES, LEAGUE_SEASON, TEAM_BY_ID } from '../data/leagues';
import { CONTINENTS, NATIONS, type Continent } from '../data/nations';
import { suggestionMeta } from '../lib/mysteryGuess';
import { GUESS_MS, MODE_TITLE, PICK_MS, RESULT_MS, TARGET_SCORE, isDecided, type DuelMode, type DuelState, type Pick, type PickKind, type Seat } from '../lib/duel/engine';
import { PoolWorld } from '../lib/duel/world';
import { LocalDuelSession, type DuelSession } from '../lib/duel/local';

const NAMES_KEY = 'fsg.duel.v1';
const loadNames = (fallback: [string, string]): [string, string] => {
  try { const s = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null'); if (s && Array.isArray(s.names)) return s.names; } catch { /* yoksay */ }
  return fallback;
};

let worldCache: PoolWorld | null = null;
const getWorld = () => (worldCache ||= new PoolWorld(getPool()));

export const pickLabel = (p: Pick) => (p.kind === 'team' ? TEAM_BY_ID.get(p.value)?.name || p.value : p.value);
const teamLeague = (id: string) => LEAGUES.find((l) => l.teams.some((t) => t.id === id));
const seatCls = (s: Seat) => (s === 0 ? 'p1' : 'p2');

/* ------------------------------ Kök ------------------------------ */

export function Duel({ mode, defaultNames, onActiveChange, onHome }: { mode: DuelMode; defaultNames: [string, string]; onActiveChange: (a: boolean) => void; onHome: () => void }) {
  const [session, setSession] = useState<DuelSession | null>(null);
  const [names, setNames] = useState<[string, string]>(() => loadNames(defaultNames));
  const [loading, setLoading] = useState(false);

  useEffect(() => { onActiveChange(!!session); }, [session, onActiveChange]);
  useEffect(() => () => { onActiveChange(false); }, [onActiveChange]);
  useEffect(() => () => session?.dispose(), [session]);

  const start = (n: [string, string]) => {
    setNames(n);
    try { localStorage.setItem(NAMES_KEY, JSON.stringify({ names: n })); } catch { /* yoksay */ }
    setLoading(true);
    // Havuz ilk kez açılırken (on binlerce futbolcu) arayüz donmasın diye bir kare bekle.
    setTimeout(() => { const w = getWorld(); setSession(new LocalDuelSession(mode, n, w)); setLoading(false); sfx.start(); }, 30);
  };

  if (!session) return <DuelSetup mode={mode} names={names} loading={loading} onStart={start} />;
  return <DuelPlay key={String(session.getState().seed)} session={session} onReplay={() => { session.dispose(); setSession(null); start(names); }} onHome={() => { session.dispose(); setSession(null); onHome(); }} />;
}

/* ------------------------------ Kurulum ------------------------------ */

function DuelSetup({ mode, names, loading, onStart }: { mode: DuelMode; names: [string, string]; loading: boolean; onStart: (n: [string, string]) => void }) {
  const [n1, setN1] = useState(names[0]);
  const [n2, setN2] = useState(names[1]);
  const a = n1.trim() || 'Oyuncu 1', b = n2.trim() || 'Oyuncu 2';
  const same = a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  return (
    <div className="duel">
      <section className="panel duel-intro">
        <p className="kicker">2 kişilik düello · İlk {TARGET_SCORE} puan kazanır</p>
        <h1 data-testid="duel-title">{MODE_TITLE[mode]}</h1>
        <p className="lede">{mode === 'teams'
          ? 'Oyuncular sırayla birer takım seçer. Sonra iki takımda da forma giymiş bir futbolcu aranır; doğru ismi ilk yazan puanı alır.'
          : 'Bir oyuncu takım, diğeri milliyet seçer. Sonra o takımda forma giymiş ve o ülkeyi temsil eden bir futbolcu aranır; doğru ismi ilk yazan puanı alır.'}</p>
        <p className="duel-local" role="note"><b>Yerel test modu:</b> çevrimiçi eşleşme henüz yok. İki oyuncu aynı cihazda, aynı ekranda oynar; seçimler, cevaplar ve puanlar ayrı tutulur.</p>
      </section>
      <form className="panel setup" onSubmit={(e) => { e.preventDefault(); if (!same && !loading) onStart([a, b]); }}>
        <div className="players">
          <div className="field"><label htmlFor="d1">1. oyuncu</label><input id="d1" className="p1" value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" /></div>
          <span className="vs" aria-hidden="true">VS</span>
          <div className="field"><label htmlFor="d2">2. oyuncu</label><input id="d2" className="p2" value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" /></div>
        </div>
        {same && <p className="err">İki oyuncuya farklı isim ver.</p>}
        <div className="start-foot">
          <p className="muted">{POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanı · {LEAGUES.length} ülkenin en üst ligi ({LEAGUE_SEASON})</p>
          <button className="btn primary big" type="submit" disabled={same || loading} data-testid="duel-start">{loading ? <span className="fx-loading">Veri tabanı açılıyor…</span> : 'Maçı başlat'}</button>
        </div>
      </form>
      <section className="panel how">
        <h2>Kurallar</h2>
        <ol>
          {mode === 'teams'
            ? <li>Her rauntta iki oyuncu da birer takım seçer (seçim süresi {PICK_MS / 1000} sn). İlk seçen oyuncu raunttan raunda değişir. İkinci takım listesinde yalnızca ilk takımla en az bir ortak futbolcusu olan takımlar seçilebilir.</li>
            : <li>Her rauntta bir oyuncu takım, diğeri milliyet seçer (seçim süresi {PICK_MS / 1000} sn). Görevler her raunt yer değiştirir; iki oyuncu da eşit sayıda takım ve milliyet seçer. Milliyet listesinde yalnızca o takımda oynamış futbolcusu olan ülkeler seçilebilir.</li>}
          <li>Süre dolarsa sistem o oyuncu adına geçerli seçeneklerden rastgele birini seçer.</li>
          <li>Seçimler bitince iki oyuncunun da {GUESS_MS / 1000} saniyesi var. Doğru futbolcuyu ilk yazan 1 puan alır; yanlış cevap puan kaybettirmez, tekrar denenebilir.</li>
          <li>{GUESS_MS / 1000} saniyede kimse bilemezse puan verilmez, yeni raunt başlar. İlk {TARGET_SCORE} puana ulaşan kazanır.</li>
          <li>Yalnızca o takımda gerçekten forma giymiş futbolcular sayılır (Wikidata kulüp kariyeri; maç sayısı açıkça 0 olan kayıtlar sayılmaz). Türkçe karakter ve büyük/küçük harf fark etmez; tam ad, kısa ad ve bilinen diğer yazımlar kabul edilir.</li>
        </ol>
      </section>
    </div>
  );
}

/* ------------------------------ Oyun ------------------------------ */

function useSession(session: DuelSession): DuelState {
  const [s, setS] = useState(session.getState());
  useEffect(() => session.subscribe(setS), [session]);
  return s;
}
function useNow(ms = 200): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

function DuelPlay({ session, onReplay, onHome }: { session: DuelSession; onReplay: () => void; onHome: () => void }) {
  const s = useSession(session);
  const now = useNow();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [s.round, s.phase === 'over']);
  if (s.phase === 'over') return <DuelOver s={s} onReplay={onReplay} onHome={onHome} />;
  return (
    <div className={`duel duel-play phase-${s.phase}`} data-testid="duel-play" data-phase={s.phase}>
      <DuelBoard s={s} />
      {s.phase === 'pick' && <PickStage s={s} now={now} session={session} />}
      {s.phase === 'guess' && <GuessStage s={s} now={now} session={session} />}
      {s.phase === 'result' && <ResultStage s={s} now={now} session={session} />}
    </div>
  );
}

function DuelBoard({ s }: { s: DuelState }) {
  return (
    <div className="scoreboard duel-board" aria-label="Skor tabelası">
      <div className="sb-team sb-left"><span className="sb-name">{s.names[0]}</span></div>
      <div className="sb-center">
        <div className="sb-digits" data-testid="duel-score"><Digit v={s.scores[0]} /><span className="sb-sep">-</span><Digit v={s.scores[1]} /></div>
        <div className="sb-round">Raunt {s.round} · İlk {TARGET_SCORE} puan kazanır</div>
      </div>
      <div className="sb-team sb-right"><span className="sb-name">{s.names[1]}</span></div>
    </div>
  );
}

function Countdown({ deadline, total, now, label }: { deadline: number; total: number; now: number; label: string }) {
  const left = Math.max(0, deadline - now);
  const sec = Math.ceil(left / 1000);
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const prevSec = useRef(sec);
  useEffect(() => {
    if (sec !== prevSec.current && sec > 0 && sec <= 5) (sec <= 3 ? sfx.tickUrgent : sfx.tick)();
    prevSec.current = sec;
  }, [sec]);
  return (
    <div className={`duel-timer${sec <= 5 ? ' low' : ''}`} role="timer" aria-label={`${label}: ${sec} saniye`}>
      <b data-testid="duel-seconds">{sec}</b><span>{label}</span>
      <div className="duel-timer-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function PickChips({ s }: { s: DuelState }) {
  return (
    <div className="duel-matchup" aria-label="Bu raunttaki seçimler">
      {s.picks.map((p, i) => (
        <div key={i} className={`duel-pickcard ${seatCls(p.by)}`} data-testid={`pick-${i}`}>
          <span className="duel-pk-kind">{p.kind === 'team' ? (teamLeague(p.value)?.league || 'Takım') : 'Milliyet'} · {s.names[p.by]}{p.auto ? ' (süre doldu, otomatik)' : ''}</span>
          <b>{pickLabel(p)}</b>
        </div>
      )).flatMap((el, i) => (i ? [<span key={`x${i}`} className="duel-x" aria-hidden="true">×</span>, el] : [el]))}
    </div>
  );
}

/* ---- Seçim ---- */

function PickStage({ s, now, session }: { s: DuelState; now: number; session: DuelSession }) {
  const turn = s.queue[0];
  const world = getWorld();
  const valid = useMemo(() => new Set(world.options(turn.kind, s.picks)), [world, turn.kind, s.picks]);
  const choose = (v: string) => session.send({ type: 'pick', seat: turn.seat, value: v });
  return (
    <>
      <section className={`panel duel-turn ${seatCls(turn.seat)}`}>
        <div className="duel-turn-head">
          <div>
            <p className="kicker">Raunt {s.round} · {s.picks.length + 1}. seçim</p>
            <h2 data-testid="duel-turn"><span className={`duel-who ${seatCls(turn.seat)}`}>{s.names[turn.seat]}</span> {turn.kind === 'team' ? 'bir takım seçiyor' : 'bir milliyet seçiyor'}</h2>
          </div>
          <Countdown deadline={s.deadline} total={PICK_MS} now={now} label="sn seçim süresi" />
        </div>
        {s.picks.length > 0 && <PickChips s={s} />}
      </section>
      {turn.kind === 'team' ? <TeamPicker key={s.round + ':' + s.picks.length} valid={valid} taken={s.picks} onPick={choose} /> : <NationPicker key={s.round} valid={valid} onPick={choose} />}
    </>
  );
}

function TeamPicker({ valid, taken, onPick }: { valid: Set<string>; taken: Pick[]; onPick: (id: string) => void }) {
  const [country, setCountry] = useState<string | null>(null);
  const league = LEAGUES.find((l) => l.code === country);
  const constrained = taken.length > 0;
  return (
    <section className="panel duel-picker" aria-label="Takım seçimi">
      <p className="duel-step">1 · Ülke seç</p>
      <div className="duel-countries" role="tablist">
        {LEAGUES.map((l) => (
          <button key={l.code} type="button" role="tab" aria-selected={country === l.code} className={`duel-country${country === l.code ? ' on' : ''}`} onClick={() => setCountry(l.code)} data-testid={`country-${l.code}`}>
            <b>{l.country}</b><span>{l.league}</span>
          </button>
        ))}
      </div>
      {league && (
        <>
          <p className="duel-step">2 · {league.league} takımı seç</p>
          <div className="duel-teams">
            {league.teams.map((t) => {
              const ok = valid.has(t.id);
              const same = taken.some((p) => p.kind === 'team' && p.value === t.id);
              return (
                <button key={t.id} type="button" className="duel-team" disabled={!ok} onClick={() => onPick(t.id)} data-team={t.id} data-testid={`team-${t.id}`}>
                  <b>{t.name}</b>{!ok && <span>{same ? 'zaten seçildi' : constrained ? 'ortak futbolcu yok' : 'veri yok'}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function NationPicker({ valid, onPick }: { valid: Set<string>; onPick: (n: string) => void }) {
  const [cont, setCont] = useState<Continent | 'all'>('all');
  const [q, setQ] = useState('');
  const norm = (x: string) => x.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const list = NATIONS.filter((n) => valid.has(n.name) && (cont === 'all' || n.continent === cont) && (!q.trim() || norm(n.name).includes(norm(q.trim()))));
  const counts = useMemo(() => Object.fromEntries(CONTINENTS.map((c) => [c, NATIONS.filter((n) => n.continent === c && valid.has(n.name)).length])), [valid]);
  return (
    <section className="panel duel-picker" aria-label="Milliyet seçimi">
      <div className="duel-nat-head">
        <div className="seg sm" role="tablist">
          <button type="button" className={cont === 'all' ? 'on' : ''} onClick={() => setCont('all')}>Tümü</button>
          {CONTINENTS.map((c) => <button key={c} type="button" className={cont === c ? 'on' : ''} disabled={!counts[c]} onClick={() => setCont(c)}>{c}</button>)}
        </div>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ülke ara…" aria-label="Ülke ara" data-testid="nat-search" />
      </div>
      <p className="hint">Yalnızca seçilen takımda forma giymiş futbolcusu olan ülkeler listelenir.</p>
      <div className="duel-nats">
        {list.map((n) => <button key={n.name} type="button" className="duel-nat" onClick={() => onPick(n.name)} data-testid={`nat-${n.name}`}>{n.name}</button>)}
        {!list.length && <p className="muted">Bu filtrede seçilebilecek ülke yok.</p>}
      </div>
    </section>
  );
}

/* ---- Tahmin ---- */

function GuessStage({ s, now, session }: { s: DuelState; now: number; session: DuelSession }) {
  return (
    <>
      <section className="panel duel-q">
        <div className="duel-turn-head">
          <div>
            <p className="kicker">Raunt {s.round} · Doğru cevabı ilk yazan 1 puan alır</p>
            <h2>{s.mode === 'teams' ? 'İki takımda da forma giymiş bir futbolcu yaz' : 'Bu takımda forma giymiş, bu ülkeden bir futbolcu yaz'}</h2>
          </div>
          <Countdown deadline={s.deadline} total={GUESS_MS} now={now} label="sn kaldı" />
        </div>
        <PickChips s={s} />
      </section>
      <div className="duel-guessers">
        {session.seats.map((seat) => <GuessBox key={`${s.round}-${seat}`} seat={seat} s={s} session={session} />)}
      </div>
    </>
  );
}

function GuessBox({ seat, s, session }: { seat: Seat; s: DuelState; session: DuelSession }) {
  const pool = useMemo(() => getPool(), []);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [picked, setPicked] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sugg = useMemo(() => (open ? pool.search.query(text, 6) : []), [text, open, pool]);
  const mine = s.guesses.filter((g) => g.seat === seat);
  const last = mine[mine.length - 1];
  const formRef = useRef<HTMLFormElement>(null);
  const seenGuess = useRef(mine.length);
  useEffect(() => {
    if (mine.length === seenGuess.current) return;
    seenGuess.current = mine.length;
    if (last && last.verdict.kind === 'wrong') { sfx.wrong(); pulseClass(formRef.current, 'fx-shake', 520); }
  }, [mine.length, last]);
  const id = `dg-${seat}`;
  useEffect(() => { if (seat === 0) inputRef.current?.focus({ preventScroll: true }); }, [seat]);

  const submit = (value = text, pid = picked) => {
    if (!value.trim()) return;
    session.send({ type: 'guess', seat, text: value, pickedId: pid });
    setText(''); setPicked(null); setOpen(false); setHi(-1);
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
  const fb = last && (last.verdict.kind === 'wrong'
    ? { cls: 'bad', msg: last.verdict.unknown ? `“${last.text}” veri tabanında bulunamadı. Tam adını yaz ya da listeden seç.` : `Yanlış: ${last.verdict.shown} bu eşleşmeye uymuyor.` }
    : last.verdict.kind === 'ambiguous' ? { cls: 'warn', msg: `“${last.text}” birden fazla futbolcuya uyuyor. Tam adını yaz ya da listeden seç.` } : null);

  return (
    <form ref={formRef} className={`panel duel-guess ${seatCls(seat)}`} onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off" data-testid={`guess-${seat}`}>
      <label htmlFor={id} className="gf-label"><span className={`duel-who ${seatCls(seat)}`}>{s.names[seat]}</span> tahmini</label>
      <div className="gf-input-wrap">
        <input id={id} ref={inputRef} value={text} placeholder="Futbolcu adı…" maxLength={60}
          role="combobox" aria-expanded={open && sugg.length > 0} aria-controls={`${id}-s`} aria-autocomplete="list"
          aria-activedescendant={hi >= 0 ? `${id}-o${hi}` : undefined}
          onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); setHi(-1); }} onKeyDown={onKey}
          onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} data-testid={`guess-input-${seat}`} />
        {open && sugg.length > 0 && (
          <ul id={`${id}-s`} className="gf-sugg" role="listbox">
            {sugg.map((h, i) => (
              <li key={h.player.id} id={`${id}-o${i}`} role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''}
                onMouseDown={(e) => { e.preventDefault(); setText(h.player.name); setPicked(h.player.id); setOpen(false); setHi(-1); inputRef.current?.focus(); }}>
                <span className="gf-sg-name">{h.player.name}</span><span className="gf-sg-meta">{suggestionMeta(h.player, pool)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="submit" className="btn primary" disabled={!text.trim()} data-testid={`guess-send-${seat}`}>Cevapla</button>
      {fb && <p key={mine.length} className={`gf-flash ${fb.cls}`} role="status" data-testid={`guess-fb-${seat}`}>{fb.msg}</p>}
      {mine.length > 1 && <p className="hint">Denemeler: {mine.map((g) => g.text).join(', ')}</p>}
    </form>
  );
}

/* ---- Raunt sonucu ---- */

function ResultStage({ s, now, session }: { s: DuelState; now: number; session: DuelSession }) {
  const r = s.last!;
  const decided = isDecided(s);
  const sec = Math.max(0, Math.ceil((s.deadline - now) / 1000));
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { btn.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (r.winner === null) { sfx.wrong(); return; }
    sfx.correct();
    const t = setTimeout(() => confettiBurst(panel.current?.querySelector('.duel-verdict'), 50), 60);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section ref={panel} className={`panel duel-result ${r.winner === null ? 'timeout' : 'ok ' + seatCls(r.winner)}`} data-testid="duel-result" aria-live="polite">
      <PickChips s={{ ...s, picks: r.picks }} />
      {r.winner !== null ? (
        <>
          <p className="duel-verdict">✓ <span className={`duel-who ${seatCls(r.winner)}`}>{s.names[r.winner]}</span> buldu: <b data-testid="duel-answer">{r.answerName}</b> <span className="duel-plus">+1</span></p>
          {r.examples.length > 0 && <p className="muted">Diğer doğru cevaplardan bazıları: {r.examples.join(', ')}{r.answerCount > r.examples.length + 1 ? ` (toplam ${r.answerCount} futbolcu)` : ''}</p>}
        </>
      ) : (
        <>
          <p className="duel-verdict">⏱ Süre doldu, kimse bulamadı. Puan verilmedi.</p>
          <p className="muted">Doğru cevaplardan bazıları: <b>{r.examples.join(', ')}</b>{r.answerCount > r.examples.length ? ` (toplam ${r.answerCount} futbolcu)` : ''}</p>
        </>
      )}
      <button ref={btn} className="btn primary big" onClick={() => session.send({ type: 'next' })} data-testid="duel-next">
        {decided ? 'Maç sonucunu gör' : 'Sonraki raunt'} <span className="duel-auto">({sec} sn)</span>
      </button>
      <p className="hint">{decided ? 'Maç bitti.' : `Sonraki rauntta ${s.mode === 'teams' ? 'ilk takımı' : 'takımı'} ${s.names[s.round % 2 === 0 ? 0 : 1]} seçecek.`} Sonraki ekran {RESULT_MS / 1000} saniyede kendiliğinden açılır.</p>
    </section>
  );
}

/* ---- Maç sonu ---- */

function DuelOver({ s, onReplay, onHome }: { s: DuelState; onReplay: () => void; onHome: () => void }) {
  useEffect(() => { sfx.win(); if (s.winner !== null) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="duel duel-over" data-testid="duel-over">
      <section className={`panel duel-win ${s.winner === null ? '' : seatCls(s.winner)}`}>
        <p className="kicker">{MODE_TITLE[s.mode]} · Maç sonu</p>
        <h1 data-testid="duel-winner">{s.winner === null ? 'Berabere' : `${s.names[s.winner]} kazandı!`}</h1>
        <div className="duel-final"><span className="p1">{s.names[0]}</span><b>{s.scores[0]} - {s.scores[1]}</b><span className="p2">{s.names[1]}</span></div>
        <div className="row center wrap">
          <button className="btn primary big" onClick={onReplay} data-testid="duel-replay">Rövanş</button>
          <button className="btn ghost big" onClick={onHome}>Ana ekran</button>
        </div>
      </section>
      <section className="panel">
        <h2>Rauntlar</h2>
        <ol className="duel-rounds">
          {s.history.map((r) => (
            <li key={r.round}>
              <span className="duel-r-n">{r.round}</span>
              <span className="duel-r-picks">{r.picks.map(pickLabel).join(' × ')}</span>
              <span className={`duel-r-res ${r.winner === null ? '' : seatCls(r.winner)}`}>{r.winner === null ? 'Süre doldu' : `${s.names[r.winner]} · ${r.answerName}`}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export type { PickKind };
