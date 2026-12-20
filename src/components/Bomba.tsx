/**
 * Saatli Bomba: iki oyuncu ortadaki kritere uyan futbolcuları sırayla söyler; yanlış cevap verende ya da süresi
 * bitende bomba patlar. Satranç saati: her oyuncu raunda 30 saniyeyle başlar, her doğru cevapta +3 sn. İlk 3 puan kazanır.
 * Aynı cihazda (tek telefon) ya da online (Rakip bul / Arkadaşınla, ekran src/components/BombaOnline.tsx).
 * Kurallar ve kriter üretimi: src/lib/bomba.ts. Veri: oyunun futbolcu havuzu (src/data/players).
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Scene, SceneButton, SceneChoices, SceneLink, SceneStats, SceneSteps, SubPage } from './Scene';
import { SceneArt } from './ModeArt';
import { confettiParty, pulseClass, sfx } from '../lib/fx';
import { POOL_INFO } from '../data/players/pool';
import { suggestionMeta } from '../lib/mysteryGuess';
import { OnlineDuel } from './OnlineDuel';
import { getXoxWorld } from './Xox';
import { supabaseEnabled } from '../lib/supabase';
import { useEconomy } from '../contexts/EconomyContext';
import { TROPHY_CATS } from '../data/xoxTrophies';
import { TROPHY_IDS, TROPHY_LABEL } from '../lib/xox';
import { addBombaMatch, loadBomba, saveBomba, type BombaStore } from '../data/bombaStore';
import {
  BOMBA_BANK_MS, BOMBA_INC_MS, BOMBA_TARGET, BombaWorld, answer, critChips, critText, generateCrit, isMatchOver, matchWinner, newMatch, nextRound,
  sampleAnswers, tick, timeLeft, whyWrong, type BombaFeedback, type BombaMatch, type Seat,
} from '../lib/bomba';

let bombaWorld: BombaWorld | null = null;
export const getBombaWorld = () => (bombaWorld ||= new BombaWorld(getXoxWorld()));
export const seatCls = (s: Seat) => (s === 0 ? 'p1' : 'p2');
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

/**
 * `onActiveChange(active, live)`: oyun sürüyor mu; `live` = çevrimiçi maç sürüyor (çıkmak hükmen yenilgi).
 * `onHome`: çevrimiçi maçtan ana ekrana dönüş.
 */
export function Bomba({ onActiveChange, onHome }: { onActiveChange: (active: boolean, live?: boolean) => void; onHome: () => void }) {
  const [online, setOnline] = useState<false | 'menu' | 'find'>(false);
  if (online) return <OnlineDuel mode="bomba" joinCode={null} autoFind={online === 'find'} onActiveChange={onActiveChange} onHome={onHome} onBack={() => setOnline(false)} onLocal={() => setOnline(false)} />;
  return <LocalBomba onActiveChange={onActiveChange} onOnline={setOnline} />;
}

function LocalBomba({ onActiveChange, onOnline }: { onActiveChange: (active: boolean) => void; onOnline: (how: 'menu' | 'find') => void }) {
  const [store, setStore] = useState<BombaStore>(loadBomba);
  const [match, setMatch] = useState<BombaMatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rules, setRules] = useState(false);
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
    trackAch({ k: 'local', mode: 'bomba' });
    setStore((s) => saveBomba(addBombaMatch(s, { date: new Date().toISOString(), names: match.settings.names, score: match.score })));
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (names: [string, string]) => {
    setStore((s) => saveBomba({ ...s, names }));
    setLoading(true); setError('');
    // Havuz ilk kez açılırken arayüz donmasın diye bir kare bekle
    setTimeout(() => {
      try {
        const w = getBombaWorld();
        recorded.current = false;
        setMatch(newMatch(w, { names }, generateCrit(w), Date.now(), Math.random() < 0.5 ? 0 : 1));
        sfx.start();
      } catch { setError('Kriter hazırlanamadı, tekrar dene.'); }
      setLoading(false);
    }, 30);
  };

  if (rules) return <SubPage title="Kurallar ve kaynaklar" tone="ember" onBack={() => setRules(false)}><BombaRules /></SubPage>;
  if (!match) return <BombaSetup store={store} loading={loading} error={error} onStart={start} onRules={() => setRules(true)} onOnline={onOnline} />;
  return (
    <LocalPlay key={match.settings.names.join('|')} match={match} setMatch={setMatch}
      onNext={() => { const w = getBombaWorld(); setMatch(nextRound(match, w, generateCrit(w, Math.random, match.seen), Date.now())); sfx.next(); }}
      onRematch={() => start(match.settings.names)} onSetup={() => setMatch(null)} />
  );
}

/* ------------------------------ Kurulum sahnesi ------------------------------ */

function BombaSetup({ store, loading, error, onStart, onRules, onOnline }: { store: BombaStore; loading: boolean; error: string; onStart: (n: [string, string]) => void; onRules: () => void; onOnline: (how: 'menu' | 'find') => void }) {
  const [n1, setN1] = useState(store.names[0]);
  const [n2, setN2] = useState(store.names[1]);
  const a = n1.trim() || 'Oyuncu 1', b = n2.trim() || 'Oyuncu 2';
  const same = a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const [how, setHow] = useState<'local' | 'find' | 'friend'>('local');
  const local = how === 'local';
  const go = () => {
    if (how === 'find') { onOnline('find'); return; }
    if (how === 'friend') { onOnline('menu'); return; }
    if (!same && !loading) onStart([a, b]);
  };
  const last = store.matches[0];

  return (
    <Scene tone="ember" visual={<SceneArt id="bomba" />} title="Saatli Bomba" tagline="Sırayla say, bomba sende patlamasın!" testid="scene-bomba"
      action={{ label: 'Kurallar', onClick: onRules, testid: 'bomba-rules', icon: <span aria-hidden="true">?</span> }}
      cta={<SceneButton onClick={go} disabled={local && (same || loading)} testid="bomba-start">{!local ? (how === 'find' ? 'Rakip bul' : 'Devam et') : loading ? <span className="fx-loading">Kriter hazırlanıyor…</span> : 'Maçı başlat'}</SceneButton>}>
      <SceneStats items={[
        { v: `${BOMBA_BANK_MS / 1000}+${BOMBA_INC_MS / 1000} sn`, l: 'Satranç saati', c: 'green' },
        { v: store.played, l: 'Oynanan maç', c: 'gold' },
        { v: last ? `${last.score[0]}-${last.score[1]}` : '–', l: 'Son maç', c: 'blue' },
      ]} />

      {supabaseEnabled && (
        <SceneChoices label="Nasıl oynamak istersin?" value={how} onChange={setHow} options={[
          { v: 'local', l: 'Aynı cihazda', sub: 'İki kişi tek telefonda', testid: 'bomba-how-local' },
          { v: 'find', l: 'Rakip bul', sub: 'Online, rastgele bir rakiple', testid: 'bomba-how-find' },
          { v: 'friend', l: 'Arkadaşınla', sub: 'Oda kur ya da kodla katıl', testid: 'bomba-how-friend' },
        ]} />
      )}
      {local && (
        <>
          <form className="scene-card scene-players" onSubmit={(e) => { e.preventDefault(); go(); }}>
            <label className="p1"><span>1. oyuncu</span><input value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" data-testid="bomba-name-0" /></label>
            <span className="vs" aria-hidden="true">VS</span>
            <label className="p2"><span>2. oyuncu</span><input value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" data-testid="bomba-name-1" /></label>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
          {same && <p className="err">İki oyuncuya farklı isim ver.</p>}
        </>
      )}

      <SceneSteps steps={[
        <>Ortaya bir kriter gelir: ör. <b>Hem Milan hem Real Madrid formasını giymiş futbolcular</b>.</>,
        <>Sırayla kritere uyan bir futbolcu yazarsınız. Doğruysa <b>bomba rakibe</b> geçer.</>,
        <>Her oyuncu raunda <b>{BOMBA_BANK_MS / 1000} saniyeyle</b> başlar; süre yalnızca kendi sıranda akar, her doğru cevapta <b>+{BOMBA_INC_MS / 1000} sn</b> eklenir.</>,
        <>Yanlış cevap veren ya da süresi biten oyuncuda <b>bomba patlar</b>, rakibi 1 puan alır.</>,
        `!İlk ${BOMBA_TARGET} puana ulaşan kazanır. Aynı raundda bir futbolcu bir kez söylenebilir.`,
      ]} />
      {error && <p className="err">{error}</p>}
      <p className="scene-note">Kriterler ve cevaplar oyunun {POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanından gelir; her kriterin çok sayıda tanınmış cevabı vardır.</p>
      <div className="scene-links"><SceneLink onClick={onRules}>Tüm kurallar ve kaynaklar</SceneLink></div>
    </Scene>
  );
}

/* ------------------------------ Ortak oyun sahnesi ------------------------------ */

export type BombaFlash = { fb: Exclude<BombaFeedback, { kind: 'invalid' }> | { kind: 'timeout'; seat: Seat }; n: number };

/** Saniye geçişlerinde tık sesi (son 5 saniyede daha belirgin) */
function useTicking(active: boolean, ms: number) {
  const sec = Math.ceil(ms / 1000);
  const prev = useRef(sec);
  useEffect(() => {
    if (active && sec < prev.current && sec > 0) (sec <= 5 ? sfx.tickUrgent : sfx.tick)();
    prev.current = sec;
  }, [sec, active]);
}

const fmt = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',');

/**
 * Skor, kriter, bomba ve söylenen futbolcular. `left`: iki oyuncunun kalan süresi (ms).
 * `me`: çevrimiçide bu ekranın koltuğu (aynı cihazda verilmez).
 */
export function BombaStage({ m, names, left, me, flash, children }: {
  m: BombaMatch; names: [string, string]; left: [number, number]; me?: Seat; flash: BombaFlash | null; children?: React.ReactNode;
}) {
  const world = getBombaWorld();
  const r = m.round;
  const playing = !r.boom;
  const turnLeft = left[r.turn];
  const heat = playing ? Math.max(0, 1 - turnLeft / BOMBA_BANK_MS) : 1;
  useTicking(playing, turnLeft);
  const stageRef = useRef<HTMLDivElement>(null);
  const boomed = !!r.boom;
  useEffect(() => {
    if (!r.boom) return;
    sfx.boom();
    pulseClass(stageRef.current, 'fx-shake', 600);
  }, [boomed]); // eslint-disable-line react-hooks/exhaustive-deps

  const side = (s: Seat) => (
    <div className={`bb-side ${seatCls(s)}${playing && r.turn === s ? ' on' : ''}${r.boom?.seat === s ? ' lost' : ''}`} data-testid={`bomba-side-${s}`}>
      <span className="bb-name">{names[s]}{me === s && <small> (sen)</small>}</span>
      <span className="bb-pts" aria-label={`${m.score[s]} puan`}>{Array.from({ length: BOMBA_TARGET }, (_, i) => <i key={i} className={i < m.score[s] ? 'on' : ''} />)}</span>
      <strong className={`bb-clock${playing && r.turn === s && left[s] <= 5000 ? ' low' : ''}`} data-testid={`bomba-clock-${s}`}>{fmt(left[s])}</strong>
    </div>
  );

  return (
    <div className={`bomba tone-ember${boomed ? ' boomed' : ''}`} ref={stageRef} data-testid="bomba-stage" data-turn={r.turn}>
      <div className="bb-score">
        {side(0)}
        <div className="bb-mid"><b>{m.number}. raund</b><small>{BOMBA_TARGET} puan kazanır</small></div>
        {side(1)}
      </div>

      <section className="bb-crit" aria-live="polite" data-testid="bomba-crit">
        <div className="bb-chips">{critChips(r.crit).map((c) => <span key={c.label} className={`xox-chip k-${c.kind}`}>{c.label}</span>)}</div>
        <h2>{critText(r.crit)}</h2>
      </section>

      <div className={`bb-arena ${seatCls(r.turn)}`}>
        <div className={`bb-bomb${playing ? '' : ' gone'}`} style={{ '--heat': heat.toFixed(3) } as React.CSSProperties} aria-hidden="true">
          <svg viewBox="0 0 120 120" width="120" height="120">
            <path className="bb-fuse" d="M78 30 C 88 12, 104 18, 100 6" fill="none" strokeWidth="5" strokeLinecap="round" pathLength={1} style={{ strokeDasharray: `${Math.max(0.02, 1 - heat).toFixed(3)} 2` }} />
            <rect x="66" y="26" width="18" height="14" rx="3" transform="rotate(35 75 33)" className="bb-cap" />
            <circle cx="56" cy="68" r="40" className="bb-body" />
            <circle cx="42" cy="54" r="10" className="bb-shine" />
          </svg>
        </div>
        {boomed && <div className="bb-boom" aria-hidden="true"><b>BUM!</b></div>}
        {playing && (
          <p className="bb-who" data-testid="bomba-turn">
            {me === undefined ? <>Bomba <b className={seatCls(r.turn)}>{names[r.turn]}</b> oyuncusunda</> : r.turn === me ? <b className={seatCls(me)}>Bomba sende!</b> : <>Bomba <b className={seatCls(r.turn)}>{names[r.turn]}</b> oyuncusunda</>}
          </p>
        )}
      </div>

      {flash && playing && <BombaFlashLine key={flash.n} flash={flash} names={names} me={me} />}

      {children}

      {r.chain.length > 0 && (
        <section className="bb-chain" data-testid="bomba-chain">
          <h3>Söylenenler <small>{r.chain.length}</small></h3>
          <ol>{[...r.chain].reverse().map((c) => <li key={c.playerId} className={seatCls(c.seat)}>{world.pool.byId.get(c.playerId)?.name}</li>)}</ol>
        </section>
      )}
    </div>
  );
}

export function BombaFlashLine({ flash, names, me }: { flash: BombaFlash; names: [string, string]; me?: Seat }) {
  const fb = flash.fb;
  let cls = 'warn', body: React.ReactNode = null;
  const you = (s: Seat) => (me !== undefined && s === me);
  if (fb.kind === 'correct') { cls = 'ok'; body = <><b>{fb.name}</b> doğru! Bomba {you(fb.seat) ? 'rakibine' : me !== undefined ? 'sana' : names[other(fb.seat)] + ' oyuncusuna'} geçti.</>; }
  else if (fb.kind === 'timeout') { cls = 'bad'; body = <>{you(fb.seat) ? 'Süren bitti' : `${names[fb.seat]} oyuncusunun süresi bitti`}, bomba patladı!</>; }
  else if (fb.kind === 'ambiguous') { body = <>“{fb.text}” birden fazla futbolcuya uyuyor. Tam adını yaz ya da listeden seç; süre akıyor!</>; }
  else if (fb.kind === 'used') { body = <><b>{fb.name}</b> bu raundda zaten söylendi. Başka birini yaz; süre akıyor!</>; }
  else if (fb.kind === 'wrong') { cls = 'bad'; body = fb.name ? <><b>{fb.name}</b> kritere uymuyor, bomba patladı!</> : fb.unknown ? <>“{fb.text}” veri tabanında bulunamadı, bomba patladı!</> : <>“{fb.text}” kritere uymuyor, bomba patladı!</>; }
  return <p className={`gf-flash bb-flash ${cls}`} role="status" data-testid="bomba-flash">{body}</p>;
}

/* ---- Cevap kutusu ---- */

export function BombaInput({ seat, used, onSubmit, label }: { seat: Seat; used: Set<string>; onSubmit: (text: string, pickedId: string | null) => void; label: string }) {
  const pool = getBombaWorld().pool;
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [picked, setPicked] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sugg = useMemo(() => (open ? pool.search.query(text, 5) : []), [text, open, pool]);
  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);

  const send = (value = text, pid = picked) => { if (value.trim()) onSubmit(value, pid); };
  const choose = (i: number) => { const h = sugg[i]; if (!h) return; setOpen(false); setHi(-1); send(h.player.name, h.player.id); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && sugg.length) { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % sugg.length); }
    else if (e.key === 'ArrowUp' && sugg.length) { e.preventDefault(); setHi((h) => (h <= 0 ? sugg.length - 1 : h - 1)); }
    else if (e.key === 'Escape') { setOpen(false); setHi(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && hi >= 0 && sugg[hi]) choose(hi); else send(); }
  };

  return (
    <form className={`bb-answer panel ${seatCls(seat)}`} onSubmit={(e) => { e.preventDefault(); send(); }} autoComplete="off" data-testid="bomba-answer">
      <label htmlFor="bb-in" className="bb-label">{label}</label>
      <div className="gf-input-wrap">
        <input id="bb-in" ref={inputRef} value={text} placeholder="Futbolcu adı…" maxLength={60}
          role="combobox" aria-expanded={open && sugg.length > 0} aria-controls="bb-s" aria-autocomplete="list"
          aria-activedescendant={hi >= 0 ? `bb-o${hi}` : undefined}
          onChange={(e) => { setText(e.target.value); setPicked(null); setOpen(true); setHi(-1); }} onKeyDown={onKey}
          onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} data-testid="bomba-input" />
        {open && sugg.length > 0 && (
          <ul id="bb-s" className="gf-sugg" role="listbox">
            {sugg.map((h, i) => (
              <li key={h.player.id} id={`bb-o${i}`} role="option" aria-selected={i === hi} className={`${i === hi ? 'on' : ''}${used.has(h.player.id) ? ' used' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); choose(i); }}>
                <span className="gf-sg-name">{h.player.name}</span>
                <span className="gf-sg-meta">{used.has(h.player.id) ? 'Bu raundda söylendi' : suggestionMeta(h.player, pool)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="submit" className="btn primary" disabled={!text.trim()} data-testid="bomba-send">Söyle</button>
    </form>
  );
}

/** Raund sonu kartı: bomba kimde patladı, neden, örnek cevaplar */
export function BombaRoundEnd({ m, names, me, children }: { m: BombaMatch; names: [string, string]; me?: Seat; children?: React.ReactNode }) {
  const world = getBombaWorld();
  const r = m.round;
  const boom = r.boom!;
  const winner = other(boom.seat);
  const mw = matchWinner(m);
  const why = boom.reason === 'wrong' && boom.playerId ? whyWrong(world, r.crit, boom.playerId) : [];
  const loserName = me === undefined ? names[boom.seat] : boom.seat === me ? 'Sende' : names[boom.seat];
  const title = mw !== null
    ? (me === undefined ? `${names[mw]} maçı kazandı!` : mw === me ? 'Maçı kazandın!' : `${names[mw]} maçı kazandı`)
    : `Bomba ${me !== undefined && boom.seat === me ? 'sende' : `${names[boom.seat]} oyuncusunda`} patladı!`;
  return (
    <section className={`panel bb-end ${seatCls(winner)}`} data-testid="bomba-end" aria-live="polite">
      <h2>{title}</h2>
      <p className="bb-reason">
        {boom.reason === 'timeout' ? <>{loserName === 'Sende' ? 'Süren bitti.' : `${loserName} oyuncusunun süresi bitti.`}</>
          : boom.playerId ? <><b>{world.pool.byId.get(boom.playerId)?.name}</b> kritere uymuyor.</>
          : boom.unknown ? <>“{boom.text}” veri tabanında yok.</> : <>“{boom.text}” kritere uymuyor.</>}
        {' '}<b className={seatCls(winner)}>{me !== undefined && winner === me ? 'Sana' : names[winner]}</b> +1 puan.
      </p>
      {why.length > 0 && <p className="xox-why">{why.map((w) => <span key={w.label} className={w.ok ? 'y' : 'n'}>{w.ok ? '✓' : '✗'} {w.label}</span>)}</p>}
      <p className="bb-score-line">Skor <b>{m.score[0]} - {m.score[1]}</b></p>
      <div className="bb-samples"><small>Söylenebilecek diğerleri ({r.answers.length - r.chain.length})</small><p>{sampleAnswers(world, r, 8).join(' · ')}</p></div>
      {children}
    </section>
  );
}

/* ------------------------------ Aynı cihazda oyun ------------------------------ */

function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function LocalPlay({ match, setMatch, onNext, onRematch, onSetup }: { match: BombaMatch; setMatch: (m: BombaMatch) => void; onNext: () => void; onRematch: () => void; onSetup: () => void }) {
  const world = getBombaWorld();
  const r = match.round;
  const { names } = match.settings;
  const playing = !r.boom;
  const now = useNow(playing);
  const [flash, setFlash] = useState<BombaFlash | null>(null);
  const n = useRef(0);
  const show = (fb: BombaFlash['fb']) => setFlash({ fb, n: ++n.current });
  useEffect(() => { setFlash(null); }, [match.number]);

  // Süre doldu: bomba patlar
  useEffect(() => {
    if (!playing || r.deadline === null || now < r.deadline) return;
    const seat = r.turn;
    setMatch(tick(match, now));
    show({ kind: 'timeout', seat });
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const over = isMatchOver(match);
  useEffect(() => { if (over) { const t = setTimeout(() => { sfx.fanfare(); confettiParty(); }, 700); return () => clearTimeout(t); } }, [over]);

  const submit = (text: string, pickedId: string | null) => {
    const res = answer(match, world, text, pickedId, Date.now());
    if (res.fb.kind === 'invalid') return;
    show(res.fb);
    if (res.fb.kind === 'correct') sfx.correct();
    else if (res.fb.kind === 'ambiguous' || res.fb.kind === 'used') sfx.wrong();
    setMatch(res.match);
  };

  const left: [number, number] = [timeLeft(r, 0, now), timeLeft(r, 1, now)];
  const used = new Set(r.chain.map((c) => c.playerId));
  return (
    <div data-testid="bomba-play">
      <BombaStage m={match} names={names} left={left} flash={flash}>
        {playing && <BombaInput key={`${match.number}-${r.chain.length}`} seat={r.turn} used={used} onSubmit={submit} label={`${names[r.turn]}, kritere uyan bir futbolcu yaz`} />}
        {!playing && (
          <BombaRoundEnd m={match} names={names}>
            <div className="xox-end-btns">
              {!over
                ? <button type="button" className="btn primary" onClick={onNext} data-testid="bomba-next">Sonraki raund</button>
                : <button type="button" className="btn primary" onClick={onRematch} data-testid="bomba-rematch">Rövanş</button>}
              {over && <button type="button" className="btn ghost" onClick={onSetup} data-testid="bomba-setup">Oyuncuları değiştir</button>}
            </div>
            {!over && <p className="hint">Sıradaki raundu {names[other(r.starter)]} başlatır.</p>}
          </BombaRoundEnd>
        )}
      </BombaStage>
    </div>
  );
}

/* ---- Kurallar ---- */

function BombaRules() {
  return (
    <div className="scene-card how xox-rules">
      <h2>Nasıl oynanır?</h2>
      <ol>
        <li>Her raundda ortaya bir kriter gelir. Örneğin “Hem Milan hem Real Madrid formasını giymiş futbolcular” ya da “Milliyeti Brezilya olan, Copa América kazanmış futbolcular”.</li>
        <li>Bomba sırası gelen oyuncudadır. Kritere uyan bir futbolcu yazar; doğruysa bomba rakibe geçer.</li>
        <li><b>Satranç saati:</b> her oyuncu raunda {BOMBA_BANK_MS / 1000} saniyeyle başlar. Süre yalnızca kendi sıranda akar; doğru cevap verince durur ve sürene {BOMBA_INC_MS / 1000} saniye eklenir. Hızlı cevap veren süre biriktirir, düşünürken bekleyenin süresi erir.</li>
        <li>Yanlış cevap verirsen ya da süren biterse bomba sende patlar; raundu kaybedersin, rakibin 1 puan alır.</li>
        <li>Bu raundda söylenmiş bir futbolcuyu ya da birden fazla ünlü futbolcuya uyan bir adı (ör. yalnızca soyadı) yazarsan bomba patlamaz, uyarı çıkar; ama süren akmaya devam eder.</li>
        <li>Her raundda yeni kriter gelir ve başlayan oyuncu değişir. İlk {BOMBA_TARGET} puana ulaşan maçı kazanır.</li>
      </ol>
      <h2>Kriterler nereden geliyor?</h2>
      <ul>
        <li>Bütün kriterler ve doğru cevaplar oyunun {POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanından türetilir (Futbol X-O-X ile aynı kurallar).</li>
        <li><b>Kulüp:</b> futbolcunun Wikidata'daki kulüp kayıtları. Altyapı ve rezerv takımları ayrı kulüp sayılır; kayıtta 0 maç yazıyorsa o dönem sayılmaz.</li>
        <li><b>Milliyet:</b> futbolcunun spor için temsil ettiği ülke.</li>
        <li><b>Mevki:</b> kayıtlı mevkilerinden biri o gruptaysa.</li>
        <li><b>Kupa ve ödüller:</b> İngilizce Vikipedi'nin kazananlar kategorileri (Aralık 2026):
          <ul>{TROPHY_IDS.map((id) => <li key={id}>{TROPHY_LABEL[id]}: <a href={`https://en.wikipedia.org/wiki/Category:${encodeURIComponent(TROPHY_CATS[id].replace(/ /g, '_'))}`} target="_blank" rel="noreferrer">{TROPHY_CATS[id]}</a></li>)}</ul>
        </li>
        <li>Süre kısa olduğu için kriterler kolay tutulur: yalnızca en tanınmış kulüp ve milliyetler kullanılır ve her kriterin en az 20 tanınmış doğru cevabı olur.</li>
        <li>Veri tabanında olmayan bir futbolcu, gerçekte doğru olsa bile kabul edilmez. Raund bitince söylenebilecek diğer cevaplardan örnekler gösterilir.</li>
      </ul>
    </div>
  );
}
