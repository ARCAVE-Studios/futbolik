/**
 * Futbol X-O-X: aynı telefonda iki kişi. Satırda 3 kulüp, sütunda 3 kulüp ya da özellik; bir kareyi almak için iki koşula
 * da uyan bir futbolcu yazılır. Yan yana, alt alta ya da çapraz 3 kare alan kazanır.
 * Kurallar ve doğrulama: src/lib/xox.ts. Veri: oyunun futbolcu havuzu (src/data/players) + src/data/xoxTrophies.ts.
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Scene, SceneButton, SceneChoices, SceneLink, SceneSeg, SceneStats, SceneSteps, SubPage } from './Scene';
import { SceneArt } from './ModeArt';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { POOL_INFO } from '../data/players/pool';
import { suggestionMeta } from '../lib/mysteryGuess';
import { getWorld } from './Duel';
import { OnlineDuel } from './OnlineDuel';
import { XoxBoard } from './XoxBoard';
import { supabaseEnabled } from '../lib/supabase';
import { useEconomy } from '../contexts/EconomyContext';
import { addMatch, loadXox, saveXox, type XoxStore } from '../data/xoxStore';
import { TROPHY_CATS } from '../data/xoxTrophies';
import {
  DIFFICULTY_LABEL, MARK, STUCK_TURNS, TROPHY_LABEL, TROPHY_IDS, XoxWorld, answer, catKind, catLabel, catRule, generateBoard, isMatchOver,
  matchWinner, newMatch, nextGame, pass, sampleAnswers, tick, usedPlayers,
  type Difficulty, type Seat, type XoxCat, type XoxFeedback, type XoxMatch, type XoxSettings,
} from '../lib/xox';

let xoxWorld: XoxWorld | null = null;
export const getXoxWorld = () => (xoxWorld ||= new XoxWorld(getWorld()));
export const seatCls = (s: Seat) => (s === 0 ? 'p1' : 'p2');

/**
 * `onActiveChange(active, live)`: oyun sürüyor mu; `live` = çevrimiçi maç sürüyor (çıkmak hükmen yenilgi).
 * `onHome`: çevrimiçi maçtan ana ekrana dönüş.
 */
export function Xox({ onActiveChange, onHome }: { onActiveChange: (active: boolean, live?: boolean) => void; onHome: () => void }) {
  const [online, setOnline] = useState<false | 'menu' | 'find'>(false);
  if (online) return <OnlineDuel mode="xox" joinCode={null} autoFind={online === 'find'} onActiveChange={onActiveChange} onHome={onHome} onBack={() => setOnline(false)} onLocal={() => setOnline(false)} />;
  return <LocalXox onActiveChange={onActiveChange} onOnline={setOnline} />;
}

function LocalXox({ onActiveChange, onOnline }: { onActiveChange: (active: boolean) => void; onOnline: (how: 'menu' | 'find') => void }) {
  const [store, setStore] = useState<XoxStore>(loadXox);
  const [match, setMatch] = useState<XoxMatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rules, setRules] = useState(false);
  const [board, setBoard] = useState(false);
  const economy = useEconomy();
  const recorded = useRef(false);

  const over = !!match && isMatchOver(match);
  const active = !!match && !over;
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);

  // Maç bitince bir kez kaydet + ödül
  useEffect(() => {
    if (!match || !over || recorded.current) return;
    recorded.current = true;
    economy.award('local');
    trackAch({ k: 'local', mode: 'xox' });
    setStore((s) => saveXox(addMatch(s, { date: new Date().toISOString(), names: match.settings.names, score: match.score, draws: match.draws, difficulty: match.settings.difficulty })));
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (settings: XoxSettings) => {
    setStore((s) => saveXox({ ...s, settings }));
    setLoading(true); setError('');
    // Havuz ilk kez açılırken arayüz donmasın diye bir kare bekle
    setTimeout(() => {
      try {
        const w = getXoxWorld();
        recorded.current = false;
        setMatch(newMatch(settings, generateBoard(w, settings.difficulty), Date.now(), Math.random() < 0.5 ? 0 : 1));
        sfx.start();
      } catch { setError('Tahta kurulamadı, tekrar dene.'); }
      setLoading(false);
    }, 30);
  };

  if (rules) return <SubPage title="Kurallar ve kaynaklar" tone="pitch" onBack={() => setRules(false)}><XoxRules /></SubPage>;
  if (board) return <SubPage title="Liderlik tablosu" tone="pitch" onBack={() => setBoard(false)}><XoxBoard /></SubPage>;
  if (!match) return <XoxSetup store={store} loading={loading} error={error} onStart={start} onRules={() => setRules(true)} onBoard={supabaseEnabled ? () => setBoard(true) : null} onOnline={onOnline} />;
  return (
    <XoxPlay key={match.number} match={match} setMatch={setMatch}
      onNext={() => { const w = getXoxWorld(); setMatch(nextGame(match, generateBoard(w, match.settings.difficulty), Date.now())); sfx.next(); }}
      onRematch={() => start(match.settings)} onSetup={() => setMatch(null)} />
  );
}

/* ------------------------------ Kurulum sahnesi ------------------------------ */

function XoxSetup({ store, loading, error, onStart, onRules, onBoard, onOnline }: { store: XoxStore; loading: boolean; error: string; onStart: (s: XoxSettings) => void; onRules: () => void; onBoard: (() => void) | null; onOnline: (how: 'menu' | 'find') => void }) {
  const init = store.settings;
  const [n1, setN1] = useState(init.names[0]);
  const [n2, setN2] = useState(init.names[1]);
  const [difficulty, setDifficulty] = useState<Difficulty>(init.difficulty);
  const [turnSec, setTurnSec] = useState(init.turnSec);
  const [target, setTarget] = useState(init.target);
  const a = n1.trim() || 'Oyuncu 1', b = n2.trim() || 'Oyuncu 2';
  const same = a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const [how, setHow] = useState<'local' | 'find' | 'friend'>('local');
  const go = () => {
    if (how === 'find') { onOnline('find'); return; }
    if (how === 'friend') { onOnline('menu'); return; }
    if (!same && !loading) onStart({ names: [a, b], difficulty, turnSec, target });
  };
  const local = how === 'local';
  const last = store.matches[0];

  return (
    <Scene tone="pitch" visual={<SceneArt id="xox" />} title="Futbol X-O-X" tagline="Kareyi almak için futbolcuyu bil, üçünü diz!" testid="scene-xox"
      action={onBoard ? { label: 'Liderlik', onClick: onBoard, testid: 'xox-board' } : { label: 'Kurallar', onClick: onRules, testid: 'xox-rules', icon: <span aria-hidden="true">?</span> }}
      cta={<SceneButton onClick={go} disabled={local && (same || loading)} testid="xox-start">{!local ? (how === 'find' ? 'Rakip bul' : 'Devam et') : loading ? <span className="fx-loading">Tahta hazırlanıyor…</span> : 'Maçı başlat'}</SceneButton>}>
      <SceneStats items={[
        { v: POOL_INFO.players.toLocaleString('tr-TR'), l: 'Futbolcu', c: 'green' },
        { v: store.played, l: 'Oynanan maç', c: 'gold' },
        { v: last ? `${last.score[0]}-${last.score[1]}` : '–', l: 'Son maç', c: 'blue' },
      ]} />

      {supabaseEnabled && (
        <SceneChoices label="Nasıl oynamak istersin?" value={how} onChange={setHow} options={[
          { v: 'local', l: 'Aynı cihazda', sub: 'İki kişi tek telefonda', testid: 'xox-how-local' },
          { v: 'find', l: 'Rakip bul', sub: 'Online, rastgele bir rakiple', testid: 'xox-how-find' },
          { v: 'friend', l: 'Arkadaşınla', sub: 'Oda kur ya da kodla katıl', testid: 'xox-how-friend' },
        ]} />
      )}
      {local && (
        <>
          <form className="scene-card scene-players" onSubmit={(e) => { e.preventDefault(); go(); }}>
            <label className="p1"><span><b className="xox-mk p1">X</b> 1. oyuncu</span><input value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" data-testid="xox-name-0" /></label>
            <span className="vs" aria-hidden="true">VS</span>
            <label className="p2"><span><b className="xox-mk p2">O</b> 2. oyuncu</span><input value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" data-testid="xox-name-1" /></label>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
          {same && <p className="err">İki oyuncuya farklı isim ver.</p>}

          <SceneSeg label="Zorluk" options={[{ v: 'easy' as Difficulty, l: 'Kolay' }, { v: 'normal' as Difficulty, l: 'Orta' }, { v: 'hard' as Difficulty, l: 'Zor' }]} value={difficulty} onChange={setDifficulty} testid={(v) => `xox-diff-${v}`} />
          <SceneSeg label="Hamle süresi" options={[{ v: 20, l: '20 sn' }, { v: 30, l: '30 sn' }, { v: 45, l: '45 sn' }, { v: 0, l: 'Süresiz' }]} value={turnSec} onChange={setTurnSec} testid={(v) => `xox-sec-${v}`} />
          <SceneSeg label="Maç" options={[{ v: 1, l: 'Tek oyun' }, { v: 2, l: '2 galibiyet' }, { v: 3, l: '3 galibiyet' }]} value={target} onChange={setTarget} testid={(v) => `xox-target-${v}`} />
        </>
      )}

      <SceneSteps steps={[
        <>Solda 3 kulüp, üstte 3 kulüp ya da özellik var (milliyet, kupa, mevki).</>,
        <>Sıra sendeyken bir kare seç ve <b>iki koşula da uyan</b> bir futbolcu yaz.</>,
        <>Doğruysa kare senin. Yanlışsa ya da süre biterse <b>sıra rakibe</b> geçer.</>,
        <>Yan yana, alt alta ya da çapraz <b>3 kare</b> alan oyunu kazanır.</>,
        '!Bir futbolcu aynı oyunda yalnızca bir kez kullanılabilir.',
      ]} />
      {error && <p className="err">{error}</p>}
      <p className="scene-note">Cevaplar oyunun {POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanına göre kontrol edilir.</p>
      <div className="scene-links"><SceneLink onClick={onRules}>Tüm kurallar ve kaynaklar</SceneLink></div>
    </Scene>
  );
}

/* ------------------------------ Oyun ------------------------------ */

function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

export type Flash = { fb: XoxFeedback | { kind: 'timeout'; seat: Seat } | { kind: 'pass'; seat: Seat }; n: number };

function XoxPlay({ match, setMatch, onNext, onRematch, onSetup }: {
  match: XoxMatch; setMatch: (m: XoxMatch) => void; onNext: () => void; onRematch: () => void; onSetup: () => void;
}) {
  const world = getXoxWorld();
  const g = match.game;
  const { names } = match.settings;
  const [sel, setSel] = useState<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [reveal, setReveal] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const now = useNow(!g.result && g.deadline !== null);
  const flashN = useRef(0);
  const show = (fb: Flash['fb']) => setFlash({ fb, n: ++flashN.current });

  // Süre doldu: sıra geçer
  useEffect(() => {
    if (g.result || g.deadline === null || now < g.deadline) return;
    const seat = g.turn;
    setMatch(tick(match, now));
    setSel(null);
    sfx.wrong();
    show({ kind: 'timeout', seat });
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // Oyun bitti: kutlama
  const ended = !!g.result;
  useEffect(() => {
    if (!g.result) return;
    if (g.result.winner !== null) {
      if (isMatchOver(match)) { sfx.fanfare(); confettiParty(); } else { sfx.perfect(); confettiBurst(boardRef.current); }
    }
  }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (text: string, pickedId: string | null) => {
    if (sel === null) return;
    const r = answer(match, world, sel, text, pickedId, Date.now());
    if (r.fb.kind === 'invalid') return;
    show(r.fb);
    if (r.fb.kind === 'correct') { sfx.correct(); setSel(null); setMatch(r.match); }
    else if (r.fb.kind === 'wrong') { sfx.wrong(); pulseClass(boardRef.current?.querySelector(`[data-cell="${sel}"]`), 'fx-shake', 520); setSel(null); setMatch(r.match); }
  };

  const doPass = () => { const seat = g.turn; setMatch(pass(match, Date.now())); setSel(null); show({ kind: 'pass', seat }); };

  const winLine = g.result?.line || [];
  const left = g.deadline !== null ? Math.max(0, g.deadline - now) : null;
  const total = match.settings.turnSec * 1000;
  const used = usedPlayers(g);

  return (
    <div className="xox tone-pitch" data-testid="xox-play">
      <div className="xox-score">
        <div className={`xox-side p1${!g.result && g.turn === 0 ? ' on' : ''}`} data-testid="xox-side-0"><b className="xox-mk p1">X</b><span>{names[0]}</span><strong>{match.score[0]}</strong></div>
        <div className="xox-mid"><span>{match.settings.target > 1 ? `${match.number}. oyun` : 'Tek oyun'}</span><small>{DIFFICULTY_LABEL[match.settings.difficulty]}{match.settings.target > 1 ? ` · ${match.settings.target} galibiyet` : ''}</small></div>
        <div className={`xox-side p2${!g.result && g.turn === 1 ? ' on' : ''}`} data-testid="xox-side-1"><strong>{match.score[1]}</strong><span>{names[1]}</span><b className="xox-mk p2">O</b></div>
      </div>

      {!g.result && (
        <div className={`xox-turn ${seatCls(g.turn)}`} data-testid="xox-turn">
          <p><b>{names[g.turn]}</b> oynuyor <span className={`xox-mk ${seatCls(g.turn)}`}>{MARK[g.turn]}</span></p>
          {left !== null && <span className={`xox-sec${left <= 5000 ? ' low' : ''}`} data-testid="xox-sec">{Math.ceil(left / 1000)} sn</span>}
          <button type="button" className="btn ghost sm" onClick={doPass} data-testid="xox-pass">Pas geç</button>
          {left !== null && <i className="xox-timebar" style={{ transform: `scaleX(${total ? left / total : 0})` }} aria-hidden="true" />}
        </div>
      )}

      <div className="xox-board" ref={boardRef} data-testid="xox-board">
        <div className="xox-corner" aria-hidden="true"><b>X</b><i>·</i><b>O</b></div>
        {g.board.cols.map((c, i) => <Head key={`c${i}`} c={c} col />)}
        {g.board.rows.map((r, ri) => (
          <div key={`r${ri}`} className="xox-rowwrap">
            <Head c={r} />
            {[0, 1, 2].map((ci) => {
              const idx = ri * 3 + ci;
              const cell = g.cells[idx];
              const win = winLine.includes(idx);
              const canPick = !g.result && !cell;
              return (
                <button key={idx} type="button" data-cell={idx} data-testid={`xox-cell-${idx}`}
                  className={`xox-cell${cell ? ` mark ${seatCls(cell.seat)}` : ''}${sel === idx ? ' sel' : ''}${win ? ' win' : ''}${!canPick ? ' locked' : ''}`}
                  onClick={() => canPick && setSel(sel === idx ? null : idx)} disabled={!canPick}
                  aria-label={`${catLabel(r)} × ${catLabel(g.board.cols[ci])}${cell ? `: ${MARK[cell.seat]}, ${world.pool.byId.get(cell.playerId)?.name}` : ''}`}>
                  {cell ? (
                    <>
                      <b className="xox-big">{MARK[cell.seat]}</b>
                      <span className="xox-who">{world.pool.byId.get(cell.playerId)?.name}</span>
                    </>
                  ) : reveal ? (
                    <span className="xox-rev">{sampleAnswers(world, g, idx, 2).map((n) => <i key={n}>{n}</i>)}</span>
                  ) : <span className="xox-plus" aria-hidden="true">+</span>}
                  {reveal && <small className="xox-cnt">{g.board.answers[idx].length} cevap</small>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {flash && <FlashLine key={flash.n} flash={flash} names={names} g={g} />}

      {!g.result && sel !== null && (
        <AnswerBox key={`${sel}-${g.moves.length}`} cell={sel} match={match} world={world} used={used} onSubmit={submit} onCancel={() => setSel(null)} />
      )}
      {!g.result && sel === null && <p className="xox-hint">Bir kare seç, sonra o karenin satırına ve sütununa uyan futbolcuyu yaz.</p>}

      {g.result && (
        <GameEnd match={match} reveal={reveal} onReveal={() => setReveal((v) => !v)} onNext={onNext} onRematch={onRematch} onSetup={onSetup} />
      )}
    </div>
  );
}

export function Head({ c, col }: { c: XoxCat; col?: boolean }) {
  return (
    <div className={`xox-head ${col ? 'col' : 'row'} k-${c.kind}`} title={catRule(c)}>
      <small>{catKind(c)}</small>
      <b>{catLabel(c)}</b>
    </div>
  );
}

/** `me`: çevrimiçide bu ekranın koltuğu ("sıra sende / rakibinde" yazılır); aynı cihazda verilmez. */
export function FlashLine({ flash, names, g, me }: { flash: Flash; names: [string, string]; g: XoxMatch['game']; me?: Seat }) {
  const fb = flash.fb;
  const toOpp = me === undefined ? 'Sıra rakipte.' : 'seat' in fb && fb.seat === me ? 'Sıra rakibinde.' : 'Sıra sende.';
  let cls = 'warn', body: React.ReactNode = null;
  if (fb.kind === 'correct') { cls = 'ok'; body = <><b>{fb.name}</b> doğru! Kare {names[fb.seat]} oyuncusunun.</>; }
  else if (fb.kind === 'timeout') { cls = 'bad'; body = <>Süre doldu. Sıra {names[fb.seat === 0 ? 1 : 0]} oyuncusunda.</>; }
  else if (fb.kind === 'pass') { cls = 'skip'; body = <>{names[fb.seat]} pas geçti.</>; }
  else if (fb.kind === 'ambiguous') { body = <>“{fb.text}” birden fazla futbolcuya uyuyor. Tam adını yaz ya da listeden seç. Sıra sende.</>; }
  else if (fb.kind === 'used') { body = <><b>{fb.name}</b> bu oyunda zaten kullanıldı. Başka bir futbolcu yaz, sıra sende.</>; }
  else if (fb.kind === 'wrong') {
    cls = 'bad';
    const r = g.board.rows[Math.floor(fb.cell / 3)], c = g.board.cols[fb.cell % 3];
    body = fb.name ? (
      <>
        <b>{fb.name}</b> bu kareye uymuyor. {toOpp}
        <span className="xox-why">
          <span className={fb.fitsRow ? 'y' : 'n'}>{fb.fitsRow ? '✓' : '✗'} {catRule(r)}</span>
          <span className={fb.fitsCol ? 'y' : 'n'}>{fb.fitsCol ? '✓' : '✗'} {catRule(c)}</span>
        </span>
      </>
    ) : fb.unknown
      ? <>“{fb.text}” veri tabanında bulunamadı. {toOpp}</>
      : <>“{fb.text}” bu kareye uymuyor. {toOpp}</>;
  }
  return <p className={`gf-flash xox-flash ${cls}`} role="status" data-testid="xox-flash">{body}</p>;
}

/* ---- Cevap kutusu ---- */

export function AnswerBox({ cell, match, world, used, onSubmit, onCancel }: {
  cell: number; match: XoxMatch; world: XoxWorld; used: Set<string>; onSubmit: (text: string, pickedId: string | null) => void; onCancel: () => void;
}) {
  const pool = world.pool;
  const g = match.game;
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [picked, setPicked] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sugg = useMemo(() => (open ? pool.search.query(text, 6) : []), [text, open, pool]);
  const r = g.board.rows[Math.floor(cell / 3)], c = g.board.cols[cell % 3];
  const seat = g.turn;
  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); inputRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }, []);

  const send = (value = text, pid = picked) => { if (value.trim()) onSubmit(value, pid); };
  const choose = (i: number) => { const h = sugg[i]; if (!h) return; setText(h.player.name); setPicked(h.player.id); setOpen(false); setHi(-1); inputRef.current?.focus(); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && sugg.length) { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % sugg.length); }
    else if (e.key === 'ArrowUp' && sugg.length) { e.preventDefault(); setHi((h) => (h <= 0 ? sugg.length - 1 : h - 1)); }
    else if (e.key === 'Escape') { if (open) { setOpen(false); setHi(-1); } else onCancel(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && hi >= 0 && sugg[hi]) choose(hi); else send(); }
  };

  return (
    <form className={`xox-answer panel ${seatCls(seat)}`} onSubmit={(e) => { e.preventDefault(); send(); }} autoComplete="off" data-testid="xox-answer">
      <div className="xox-q">
        <span className={`xox-chip k-${r.kind}`}>{catLabel(r)}</span>
        <span className="xox-times" aria-hidden="true">×</span>
        <span className={`xox-chip k-${c.kind}`}>{catLabel(c)}</span>
      </div>
      <label htmlFor="xox-in" className="sr-only">{catRule(r)} ve {catRule(c)} bir futbolcu</label>
      <div className="gf-input-wrap">
        <input id="xox-in" ref={inputRef} value={text} placeholder="Futbolcu adı…" maxLength={60}
          role="combobox" aria-expanded={open && sugg.length > 0} aria-controls="xox-s" aria-autocomplete="list"
          aria-activedescendant={hi >= 0 ? `xox-o${hi}` : undefined}
          onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); setHi(-1); }} onKeyDown={onKey}
          onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} data-testid="xox-input" />
        {open && sugg.length > 0 && (
          <ul id="xox-s" className="gf-sugg" role="listbox">
            {sugg.map((h, i) => (
              <li key={h.player.id} id={`xox-o${i}`} role="option" aria-selected={i === hi} className={`${i === hi ? 'on' : ''}${used.has(h.player.id) ? ' used' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); choose(i); }}>
                <span className="gf-sg-name">{h.player.name}</span>
                <span className="gf-sg-meta">{used.has(h.player.id) ? 'Bu oyunda kullanıldı' : suggestionMeta(h.player, pool)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="xox-actions">
        <button type="button" className="btn ghost" onClick={onCancel} data-testid="xox-cancel">Başka kare</button>
        <button type="submit" className="btn primary" disabled={!text.trim()} data-testid="xox-send">Cevapla</button>
      </div>
    </form>
  );
}

/* ---- Oyun / maç sonu ---- */

function GameEnd({ match, reveal, onReveal, onNext, onRematch, onSetup }: { match: XoxMatch; reveal: boolean; onReveal: () => void; onNext: () => void; onRematch: () => void; onSetup: () => void }) {
  const g = match.game;
  const res = g.result!;
  const { names, target } = match.settings;
  const mw = matchWinner(match);
  const title = mw !== null
    ? `${names[mw]} maçı kazandı!`
    : res.winner !== null ? `${names[res.winner]} bu oyunu kazandı!` : res.reason === 'stuck' ? 'Tahta kilitlendi: berabere' : 'Berabere!';
  const sub = mw !== null
    ? `Skor ${match.score[0]} - ${match.score[1]}${match.draws ? ` (${match.draws} beraberlik)` : ''}`
    : res.reason === 'stuck' ? `Üst üste ${STUCK_TURNS} hamlede kimse kare alamadı.`
    : res.reason === 'full' ? 'Bütün kareler doldu, üçlü dizilen olmadı.'
    : target > 1 ? `Maç ${target} galibiyete. Sıradaki oyunu ${names[g.starter === 0 ? 1 : 0]} başlatır.` : '';
  const who = mw ?? res.winner;
  return (
    <section className={`panel xox-end${who !== null ? ` ${seatCls(who)}` : ''}`} data-testid="xox-end" aria-live="polite">
      {who !== null && <b className={`xox-mk big ${seatCls(who)}`}>{MARK[who]}</b>}
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      <div className="xox-end-btns">
        {mw === null
          ? <button type="button" className="btn primary" onClick={onNext} data-testid="xox-next">Sonraki oyun</button>
          : <button type="button" className="btn primary" onClick={onRematch} data-testid="xox-rematch">Rövanş</button>}
        <button type="button" className="btn ghost" onClick={onReveal} data-testid="xox-reveal">{reveal ? 'Cevapları gizle' : 'Olası cevaplar'}</button>
        {mw !== null && <button type="button" className="btn ghost" onClick={onSetup} data-testid="xox-setup">Ayarlar</button>}
      </div>
    </section>
  );
}

/* ---- Kurallar ---- */

function XoxRules() {
  return (
    <div className="scene-card how xox-rules">
      <h2>Nasıl oynanır?</h2>
      <ol>
        <li>Tahtada 3 satır ve 3 sütun var. Satırlar her zaman kulüp; sütunlar kulüp, milliyet, kupa ya da mevki olabilir.</li>
        <li>Sırası gelen oyuncu boş bir kare seçer ve o karenin <b>satırına da sütununa da</b> uyan bir futbolcu yazar. Listeden seçmek en garantisi.</li>
        <li>Doğruysa kareye işareti (X ya da O) konur. Yanlışsa ya da hamle süresi biterse kare boş kalır, sıra rakibe geçer. İstersen <b>Pas geç</b> diyebilirsin.</li>
        <li>Yazdığın ad birden fazla ünlü futbolcuya uyuyorsa (ör. yalnızca soyadı) ya da futbolcu bu oyunda zaten kullanıldıysa sıra geçmez; başka bir ad yaz.</li>
        <li>Yan yana, alt alta ya da çapraz 3 kare alan oyunu kazanır. Kareler dolar ya da üst üste {STUCK_TURNS} hamlede kimse kare alamazsa oyun berabere biter.</li>
        <li>Maç birden fazla oyunsa her oyunda yeni tahta gelir ve başlayan oyuncu değişir.</li>
      </ol>
      <h2>Kontrol neye göre yapılıyor?</h2>
      <ul>
        <li><b>Kulüp:</b> futbolcunun Wikidata'daki kulüp kayıtları (oyunun {POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanı). Altyapı ve rezerv takımları ayrı kulüp sayılır; kayıtta 0 maç yazıyorsa o dönem sayılmaz.</li>
        <li><b>Milliyet:</b> futbolcunun spor için temsil ettiği ülke.</li>
        <li><b>Mevki:</b> kayıtlı mevkilerinden biri o gruptaysa (ör. hem orta saha hem forvet olarak geçen futbolcu forvet sayılır).</li>
        <li><b>Kupa ve ödüller:</b> İngilizce Vikipedi'nin kazananlar kategorileri (Aralık 2026):
          <ul>{TROPHY_IDS.map((id) => <li key={id}>{TROPHY_LABEL[id]}: <a href={`https://en.wikipedia.org/wiki/Category:${encodeURIComponent(TROPHY_CATS[id].replace(/ /g, '_'))}`} target="_blank" rel="noreferrer">{TROPHY_CATS[id]}</a></li>)}</ul>
        </li>
        <li>Tahtalar rastgele kurulur ve her karede en az bir (zorluğa göre birkaç tanınmış) doğru cevap olduğu kontrol edilir. Oyun bitince <b>Olası cevaplar</b> ile örnekleri görebilirsin.</li>
        <li>Veri tabanında olmayan bir futbolcu, gerçekte doğru olsa bile kabul edilmez.</li>
      </ul>
    </div>
  );
}

