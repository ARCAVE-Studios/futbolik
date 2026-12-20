/**
 * 2 kişilik düello modları: "2 Takım, 1 Futbolcu" ve "1 Takım, 1 Milliyet, 1 Futbolcu".
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, kulüp arması veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 *
 * Bu bileşen yalnızca bir DuelSession'ı gösterir ve oyuncu niyetlerini ona iletir. Oyun kuralları src/lib/duel/engine.ts,
 * veri tabanı bağlantısı src/lib/duel/world.ts içindedir. Oturum yerel (aynı cihazda iki oyuncu) ya da çevrimiçi (oda kodlu,
 * src/components/OnlineDuel.tsx) olabilir; çevrimiçide bu ekran yalnızca kendi koltuğunun hamlelerini gösterir.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Scene, SceneButton, SceneChoices, SceneLink, SceneStats, SceneSteps } from './Scene';
import { SceneArt } from './ModeArt';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { Digit } from './common';
import { getPool, POOL_INFO } from '../data/players/pool';
import { LEAGUES, LEAGUE_SEASON, TEAM_BY_ID } from '../data/leagues';
import { CONTINENTS, NATIONS, type Continent } from '../data/nations';
import { suggestionMeta } from '../lib/mysteryGuess';
import { GUESS_MS, MODE_TITLE, PICK_MS, PICK_TRIES, RESULT_MS, TARGET_SCORE, canPick, isDecided, myPick, pickOrder, pickTurnOf, type DuelMode, type DuelState, type Pick, type PickKind, type Seat } from '../lib/duel/engine';
import { PoolWorld } from '../lib/duel/world';
import { LocalDuelSession, type DuelSession } from '../lib/duel/local';
import type { NetState, RoomMode } from '../lib/duel/online';
import { supabaseEnabled } from '../lib/supabase';
import { OnlineDuel } from './OnlineDuel';
import { SeatName, useSeatProfiles } from './Avatar';
import { useEconomy } from '../contexts/EconomyContext';
import { FreezeButton } from './Jokers';
import { frozenLeft, timeLeft } from '../lib/jokers';

const NAMES_KEY = 'fsg.duel.v1';
const loadNames = (fallback: [string, string]): [string, string] => {
  try { const s = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null'); if (s && Array.isArray(s.names)) return s.names; } catch { /* yoksay */ }
  return fallback;
};

let worldCache: PoolWorld | null = null;
export const getWorld = () => (worldCache ||= new PoolWorld(getPool()));

export const pickLabel = (p: Pick) => (p.kind === 'team' ? TEAM_BY_ID.get(p.value)?.name || p.value : p.value);
const teamLeague = (id: string) => LEAGUES.find((l) => l.teams.some((t) => t.id === id));
const seatCls = (s: Seat) => (s === 0 ? 'p1' : 'p2');

/* ------------------------------ Kök ------------------------------ */

export function Duel({ mode, roomMode, defaultNames, joinCode, startOnline, onActiveChange, onHome }: { mode: DuelMode; roomMode?: RoomMode; defaultNames: [string, string]; joinCode?: string | null; startOnline?: boolean; onActiveChange: (a: boolean, live?: boolean) => void; onHome: () => void }) {
  const [online, setOnline] = useState<false | 'menu' | 'find'>((!!joinCode || !!startOnline) && supabaseEnabled ? 'menu' : false);
  // Düello sahnesinden gelindiyse "Geri" düello sahnesine döner; ana sayfadaki Online kartından gelindiyse ana sayfaya
  const fromScene = !startOnline && !joinCode;
  if (online) return <OnlineDuel mode={roomMode || mode} joinCode={joinCode || null} autoFind={online === 'find'} onActiveChange={onActiveChange} onHome={onHome}
    onBack={fromScene ? () => setOnline(false) : undefined} onLocal={(m) => (m === 'yakin' || m === 'xox' || m === 'bomba' ? onHome() : setOnline(false))} />;
  return <LocalDuel mode={mode} defaultNames={defaultNames} onActiveChange={onActiveChange} onHome={onHome} onOnline={(how) => setOnline(how)} />;
}

function LocalDuel({ mode, defaultNames, onActiveChange, onHome, onOnline }: { mode: DuelMode; defaultNames: [string, string]; onActiveChange: (a: boolean) => void; onHome: () => void; onOnline: (how: 'menu' | 'find') => void }) {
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

  if (!session) return <DuelSetup mode={mode} names={names} loading={loading} onStart={start} onOnline={onOnline} />;
  return <DuelPlay key={String(session.getState().seed)} session={session} onReplay={() => { session.dispose(); setSession(null); start(names); }} onHome={() => { session.dispose(); setSession(null); onHome(); }} />;
}

/* ------------------------------ Kurulum ------------------------------ */

type How = 'local' | 'find' | 'friend';

function DuelSetup({ mode, names, loading, onStart, onOnline }: { mode: DuelMode; names: [string, string]; loading: boolean; onStart: (n: [string, string]) => void; onOnline: (how: 'menu' | 'find') => void }) {
  const [n1, setN1] = useState(names[0]);
  const [n2, setN2] = useState(names[1]);
  const [how, setHow] = useState<How>('local');
  const [rules, setRules] = useState(false);
  const a = n1.trim() || 'Oyuncu 1', b = n2.trim() || 'Oyuncu 2';
  const same = a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const go = () => {
    if (how === 'find') { onOnline('find'); return; }
    if (how === 'friend') { onOnline('menu'); return; }
    if (!same && !loading) onStart([a, b]);
  };
  return (
    <Scene tone={mode === 'teams' ? 'blue' : 'steel'} visual={<SceneArt id={mode} />} title={MODE_TITLE[mode]} testid="scene-duel"
      tagline={mode === 'teams' ? 'İki takımda da oynamış futbolcuyu ilk sen yaz.' : 'Bu takımda oynamış, bu ülkeden bir futbolcu bul.'}
      cta={<SceneButton onClick={go} disabled={how === 'local' && (same || loading)} testid="duel-start">
        {how === 'local' ? (loading ? <span className="fx-loading">Veri tabanı açılıyor…</span> : 'Düelloya başla') : how === 'find' ? 'Rakip bul' : 'Devam et'}
      </SceneButton>}>
      <h2 className="sr-only" data-testid="duel-title">{MODE_TITLE[mode]}</h2>
      <SceneStats items={[
        { v: `${PICK_MS / 1000} sn`, l: 'Seçim süresi', c: 'blue' },
        { v: `${GUESS_MS / 1000} sn`, l: 'Cevap süresi', c: 'blue' },
        { v: `${TARGET_SCORE} puan`, l: 'Kazanmak için', c: 'green' },
      ]} />
      <SceneSteps steps={mode === 'teams'
        ? ['İkiniz de gizlice birer takım seçersiniz; seçimler birlikte açılır.', <>İki takımda da <b>forma giymiş</b> bir futbolcu yazın.</>, <>Doğruyu ilk yazan puanı alır. <b>Süre Dondur</b> jokeri kullanılabilir.</>]
        : ['Biri takım, diğeri ülke seçer; seçimler birlikte açılır.', <>O takımda oynamış <b>o ülkeden</b> bir futbolcu yazın.</>, <>Doğruyu ilk yazan puanı alır. <b>Süre Dondur</b> jokeri kullanılabilir.</>]} />
      {supabaseEnabled && (
        <SceneChoices label="Nasıl oynamak istersin?" value={how} onChange={setHow} options={[
          { v: 'local', l: 'Aynı cihazda', sub: 'İki kişi tek telefonda', testid: 'duel-how-local' },
          { v: 'find', l: 'Rakip bul', sub: 'Online, rastgele bir rakiple', testid: 'duel-online' },
          { v: 'friend', l: 'Arkadaşınla', sub: 'Oda kur ya da kodla katıl', testid: 'duel-how-friend' },
        ]} />
      )}
      {how === 'local' && (
        <>
          <form className="scene-card scene-players" onSubmit={(e) => { e.preventDefault(); go(); }}>
            <label className="p1">1. oyuncu<input id="d1" value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" /></label>
            <span className="vs" aria-hidden="true">VS</span>
            <label className="p2">2. oyuncu<input id="d2" value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" /></label>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
          {same && <p className="err">İki oyuncuya farklı isim ver.</p>}
        </>
      )}
      <p className="scene-note">{POOL_INFO.players.toLocaleString('tr-TR')} futbolculuk veri tabanı · {LEAGUES.length} ülkenin en üst ligi ({LEAGUE_SEASON})</p>
      <div className="scene-links"><SceneLink onClick={() => setRules((v) => !v)}>{rules ? 'Kuralları gizle' : 'Tüm kurallar'}</SceneLink></div>
      {rules && (
        <section className="scene-card how">
          <ol>
            {mode === 'teams'
              ? <li>Her rauntta iki oyuncu da birer takım seçer (seçim süresi {PICK_MS / 1000} sn).</li>
              : <li>Her rauntta bir oyuncu takım, diğeri milliyet seçer (seçim süresi {PICK_MS / 1000} sn). Görevler her raunt yer değiştirir; iki oyuncu da eşit sayıda takım ve milliyet seçer.</li>}
            <li>Seçimler gizlidir: kimse rakibinin seçimini kendi seçimini yapmadan göremez. Online'da ikiniz aynı anda seçersiniz; aynı cihazda sırayla seçersiniz, ilk seçim ikinci oyuncuya gösterilmez. İki seçim de bitince birlikte açılır.</li>
            <li>İki seçimin ortak futbolcusu yoksa (ya da ikiniz aynı takımı seçtiyseniz) seçimler gösterilir ve bir kez daha seçersiniz. Yine uymazsa sistem rastgele bir oyuncunun seçimini, diğeriyle ortak futbolcusu olan bir seçenekle değiştirir.</li>
            <li>Süre dolarsa sistem o oyuncu adına rastgele seçer (rakip seçtiyse onunla ortak futbolcusu olan bir seçenek).</li>
            <li>Seçimler bitince iki oyuncunun da {GUESS_MS / 1000} saniyesi var. Doğru futbolcuyu ilk yazan 1 puan alır; yanlış cevap puan kaybettirmez, tekrar denenebilir.</li>
            <li>{GUESS_MS / 1000} saniyede kimse bilemezse puan verilmez, yeni raunt başlar. İlk {TARGET_SCORE} puana ulaşan kazanır.</li>
            <li>Yalnızca o takımda gerçekten forma giymiş futbolcular sayılır (Wikidata kulüp kariyeri; maç sayısı açıkça 0 olan kayıtlar sayılmaz). Türkçe karakter ve büyük/küçük harf fark etmez; tam ad, kısa ad ve bilinen diğer yazımlar kabul edilir.</li>
          </ol>
        </section>
      )}
    </Scene>
  );
}

/* ------------------------------ Oyun ------------------------------ */

function useSession(session: DuelSession): DuelState {
  const [s, setS] = useState(session.getState());
  useEffect(() => session.subscribe(setS), [session]);
  return s;
}
export function useNow(ms = 200): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

/** Çevrimiçi oturumun bağlantı durumu (yerelde null) */
export function useNet(session: DuelSession): NetState | null {
  const o = session.online;
  const [n, setN] = useState<NetState | null>(o ? o.getNet() : null);
  useEffect(() => (o ? o.subscribeNet(setN) : undefined), [o]);
  return n;
}

export function DuelPlay({ session, onReplay, onHome, banner }: { session: DuelSession; onReplay: () => void; onHome: () => void; banner?: React.ReactNode }) {
  const s = useSession(session);
  const net = useNet(session);
  const now = useNow();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [s.round, s.phase === 'over']);
  if (s.phase === 'over') return <>{banner}<DuelOver s={s} net={net} me={session.seats.length === 1 ? session.seats[0] : null} onReplay={onReplay} onHome={onHome} /></>;
  return (
    <div className={`duel duel-play phase-${s.phase}`} data-testid="duel-play" data-phase={s.phase}>
      {banner}
      <DuelBoard s={s} me={session.seats.length === 1 ? session.seats[0] : null} net={net} />
      {s.phase === 'pick' && <PickStage s={s} now={now} session={session} />}
      {s.phase === 'guess' && <GuessStage s={s} now={now} session={session} />}
      {s.phase === 'result' && <ResultStage s={s} now={now} session={session} net={net} />}
    </div>
  );
}

function DuelBoard({ s, me, net }: { s: DuelState; me: Seat | null; net: NetState | null }) {
  const you = (seat: Seat) => (me === seat ? <span className="duel-you">sen</span> : null);
  const sp = useSeatProfiles(net);
  return (
    <div className="scoreboard duel-board" aria-label="Skor tabelası">
      <div className="sb-team sb-left"><SeatName name={s.names[0]} p={sp?.[0]} side="left" />{you(0)}</div>
      <div className="sb-center">
        <div className="sb-digits" data-testid="duel-score"><Digit v={s.scores[0]} /><span className="sb-sep">-</span><Digit v={s.scores[1]} /></div>
        <div className="sb-round">Raunt {s.round} · İlk {TARGET_SCORE} puan kazanır</div>
      </div>
      <div className="sb-team sb-right">{you(1)}<SeatName name={s.names[1]} p={sp?.[1]} side="right" /></div>
    </div>
  );
}

export function Countdown({ deadline, total, now, label, frozenUntil, frozenBy }: { deadline: number; total: number; now: number; label: string; frozenUntil?: number; frozenBy?: string }) {
  // Süre Dondur jokeri: donukken kalan süre donmanın başladığı andaki değerde sabit kalır
  const frozen = frozenLeft({ frozenUntil }, now);
  const left = timeLeft({ deadline, frozenUntil }, now);
  // Ekran saati en fazla 200 ms gecikmeli güncellendiği için 31 görünmesin
  const sec = Math.min(Math.ceil(left / 1000), Math.round(total / 1000));
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const prevSec = useRef(sec);
  useEffect(() => {
    if (sec !== prevSec.current && sec > 0 && sec <= 5 && !frozen) (sec <= 3 ? sfx.tickUrgent : sfx.tick)();
    prevSec.current = sec;
  }, [sec, frozen]);
  return (
    <div className={`duel-timer${sec <= 5 && !frozen ? ' low' : ''}${frozen ? ' frozen' : ''}`} role="timer" aria-label={`${label}: ${sec} saniye${frozen ? ', süre donduruldu' : ''}`} data-frozen={frozen ? 'true' : undefined}>
      <b data-testid="duel-seconds">{sec}</b><span>{frozen ? <>❄ {frozenBy ? `${frozenBy} dondurdu` : 'donduruldu'} · {Math.ceil(frozen / 1000)} sn</> : label}</span>
      <div className="duel-timer-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function PickChips({ s }: { s: DuelState }) {
  return (
    <div className="duel-matchup" aria-label="Bu raunttaki seçimler">
      {s.picks.map((p, i) => (
        <div key={i} className={`duel-pickcard ${seatCls(p.by)}`} data-testid={`pick-${i}`}>
          <span className="duel-pk-kind">{p.kind === 'team' ? (teamLeague(p.value)?.league || 'Takım') : 'Milliyet'} · {s.names[p.by]}{p.fixed ? ' (ortak futbolcu çıkmadı, sistem değiştirdi)' : p.auto ? ' (süre doldu, otomatik)' : ''}</span>
          <b>{pickLabel(p)}</b>
        </div>
      )).flatMap((el, i) => (i ? [<span key={`x${i}`} className="duel-x" aria-hidden="true">×</span>, el] : [el]))}
    </div>
  );
}

/* ---- Seçim ---- */

function PickStage({ s, now, session }: { s: DuelState; now: number; session: DuelSession }) {
  const world = getWorld();
  const local = session.seats.length > 1;
  // Bu ekranda seçim yapacak koltuk: online'da kendi koltuğun; aynı cihazda sırası gelen oyuncu
  const seat: Seat | null = local ? (s.queue[0]?.seat ?? null) : session.seats[0];
  const turn = seat === null ? null : pickTurnOf(s, seat);
  const active = seat !== null && !!turn && canPick(s, seat);
  const kind = turn?.kind ?? 'team';
  // Gizli seçim: seçenekler rakibin seçimine göre daraltılmaz
  const valid = useMemo(() => new Set(world.options(kind, [])), [world, kind]);
  const choose = (v: string) => { if (seat !== null) session.send({ type: 'pick', seat, value: v }); };
  const order = pickOrder(s.mode, s.round);
  const mine = !local && seat !== null ? myPick(s, seat) : null;
  const last = s.pickTry >= PICK_TRIES;
  return (
    <>
      <section className={`panel duel-turn ${seat !== null ? seatCls(seat) : ''}`}>
        <div className="duel-turn-head">
          <div>
            <p className="kicker">Raunt {s.round} · Gizli seçim{s.pickTry > 1 ? ` · ${s.pickTry}. deneme` : ''}</p>
            <h2 data-testid="duel-turn">
              {active && turn
                ? <>{local ? <><span className={`duel-who ${seatCls(turn.seat)}`}>{s.names[turn.seat]}</span>, </> : null}{turn.kind === 'team' ? 'bir takım seç' : 'bir milliyet seç'}</>
                : 'Rakibin seçimi bekleniyor'}
            </h2>
          </div>
          <Countdown deadline={s.deadline} total={PICK_MS} now={now} label="sn seçim süresi" />
        </div>
        <div className="duel-pickstatus" aria-label="Seçim durumu">
          {order.map((t) => {
            const p = s.picks.find((x) => x.by === t.seat);
            const own = !local && t.seat === seat && p;
            return (
              <div key={t.seat} className={`duel-pickslot ${seatCls(t.seat)}${p ? ' done' : ''}`} data-testid={`pickslot-${t.seat}`}>
                <span className="duel-pk-kind">{s.names[t.seat]} · {t.kind === 'team' ? 'Takım' : 'Milliyet'}</span>
                <b>{own ? pickLabel(p) : p ? 'Seçti ✓' : 'Seçiyor…'}</b>
              </div>
            );
          })}
        </div>
        {local && active && turn && s.picks.length > 0
          ? <p className="hint duel-blind-note" data-testid="duel-handoff">{s.names[s.picks[0].by]} seçimini gizlice yaptı. Telefonu {s.names[turn.seat]} alsın; seçimler birlikte açılacak.</p>
          : <p className="hint duel-blind-note">Seçimler gizli: ikiniz de seçince birlikte açılacak.</p>}
      </section>
      {s.clash && (
        <section className="panel duel-clash" role="status" data-testid="duel-clash">
          <p className="duel-verdict">{s.clash.reason === 'same' ? 'İkiniz de aynı takımı seçtiniz.' : 'Bu iki seçimin ortak futbolcusu yok.'}</p>
          <PickChips s={{ ...s, picks: s.clash.picks }} />
          <p className="hint">{last ? 'Son deneme: yine uymazsa sistem rastgele bir seçimi uyumlu bir seçenekle değiştirecek.' : 'Yeniden seçin.'}</p>
        </section>
      )}
      {active && turn ? (
        turn.kind === 'team'
          ? <TeamPicker key={`${s.round}:${s.pickTry}:${turn.seat}`} valid={valid} onPick={choose} />
          : <NationPicker key={`${s.round}:${s.pickTry}:${turn.seat}`} valid={valid} onPick={choose} />
      ) : (
        <section className="panel duel-wait" data-testid="duel-wait-pick">
          {mine && <p className="duel-mine">Seçimin: <b>{pickLabel(mine)}</b></p>}
          <span className="fx-loading">Rakip seçiyor…</span>
          <p className="hint">Rakibin senin seçimini göremez. Süre dolarsa sistem onun adına seçer.</p>
        </section>
      )}
    </>
  );
}

function TeamPicker({ valid, onPick }: { valid: Set<string>; onPick: (id: string) => void }) {
  const [country, setCountry] = useState<string | null>(null);
  const league = LEAGUES.find((l) => l.code === country);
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
              return (
                <button key={t.id} type="button" className="duel-team" disabled={!ok} onClick={() => onPick(t.id)} data-team={t.id} data-testid={`team-${t.id}`}>
                  <b>{t.name}</b>{!ok && <span>veri yok</span>}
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
      <p className="hint">Rakibinin takımını görmeden seç; seçimler birlikte açılır.</p>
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
          <Countdown deadline={s.deadline} total={GUESS_MS} now={now} label="sn kaldı" frozenUntil={s.frozenUntil} frozenBy={s.frozenBy !== undefined ? s.names[s.frozenBy] : undefined} />
        </div>
        <PickChips s={s} />
      </section>
      <div className="duel-guessers">
        {session.seats.map((seat) => <GuessBox key={`${s.round}-${seat}`} seat={seat} s={s} session={session} />)}
      </div>
      {session.seats.length === 1 && <OpponentTries s={s} seat={session.seats[0] === 0 ? 1 : 0} />}
    </>
  );
}

/** Çevrimiçi: rakibin yanlış denemeleri (yalnızca sayısı ve adları; doğruyu bulunca raunt zaten biter) */
function OpponentTries({ s, seat }: { s: DuelState; seat: Seat }) {
  const tries = s.guesses.filter((g) => g.seat === seat);
  return (
    <p className={`duel-opp-tries ${seatCls(seat)}`} aria-live="polite" data-testid="duel-opp-tries">
      {tries.length ? <><b>{s.names[seat]}</b> {tries.length} kez denedi: {tries.map((g) => g.text).join(', ')}</> : <><b>{s.names[seat]}</b> henüz cevap vermedi.</>}
    </p>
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
      <div className="jk-row"><FreezeButton s={s} seat={seat} round={s.round} onFreeze={() => session.send({ type: 'freeze', seat })} /></div>
      {fb && <p key={mine.length} className={`gf-flash ${fb.cls}`} role="status" data-testid={`guess-fb-${seat}`}>{fb.msg}</p>}
      {mine.length > 1 && <p className="hint">Denemeler: {mine.map((g) => g.text).join(', ')}</p>}
    </form>
  );
}

/* ---- Raunt sonucu ---- */

function ResultStage({ s, now, session, net }: { s: DuelState; now: number; session: DuelSession; net: NetState | null }) {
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
      {(() => {
        const me = net ? net.seat : null;
        const waiting = net && me !== null && net.ready[me] && !net.ready[me === 0 ? 1 : 0];
        const oppReady = net && me !== null && !net.ready[me] && net.ready[me === 0 ? 1 : 0];
        return (
          <>
            <button ref={btn} className="btn primary big" disabled={!!waiting} onClick={() => session.send({ type: 'next' })} data-testid="duel-next">
              {waiting ? 'Rakip bekleniyor…' : decided ? 'Maç sonucunu gör' : 'Sonraki raunt'} <span className="duel-auto">({sec} sn)</span>
            </button>
            {oppReady && <p className="hint duel-opp-ready">Rakibin hazır.</p>}
          </>
        );
      })()}
      <p className="hint">{net ? 'İkiniz de hazır olunca ya da süre dolunca devam edilir. ' : ''}{decided ? 'Maç bitti.' : s.mode === 'teamNat' ? `Sonraki rauntta takımı ${s.names[s.round % 2 === 0 ? 0 : 1]} seçecek.` : net ? '' : `Sonraki rauntta ilk seçimi ${s.names[s.round % 2 === 0 ? 0 : 1]} yapacak.`} Sonraki ekran {RESULT_MS / 1000} saniyede kendiliğinden açılır.</p>
    </section>
  );
}

/* ---- Maç sonu ---- */

function DuelOver({ s, net, me, onReplay, onHome }: { s: DuelState; net: NetState | null; me: Seat | null; onReplay: () => void; onHome: () => void }) {
  const lost = me !== null && s.winner !== null && s.winner !== me;
  const { award } = useEconomy();
  useEffect(() => {
    // Maç ödülü (bileşen her maç sonunda bir kez açılır; rövanş yeni bir maç sonudur)
    award(net && me !== null ? (s.winner === null ? 'online-draw' : s.winner === me ? 'online-win' : 'online-lose') : 'local');
    trackAch(net && me !== null ? { k: 'online', mode: s.mode, result: s.winner === null ? 'draw' : s.winner === me ? 'win' : 'lose' } : { k: 'local', mode: s.mode });
    if (lost) { sfx.wrong(); return; }
    sfx.win();
    if (s.winner !== null) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const opp: Seat | null = me === null ? null : me === 0 ? 1 : 0;
  const iAsked = !!net && me !== null && net.rematch[me];
  const oppAsked = !!net && opp !== null && net.rematch[opp];
  const oppGone = !!net && (net.ended !== null || (net.opponent !== null && !net.opponent.present));
  return (
    <div className="duel duel-over" data-testid="duel-over">
      <section className={`panel duel-win ${s.winner === null ? '' : seatCls(s.winner)}`}>
        <p className="kicker">{MODE_TITLE[s.mode]} · Maç sonu</p>
        <h1 data-testid="duel-winner">{s.winner === null ? 'Berabere' : me === s.winner ? 'Kazandın!' : `${s.names[s.winner]} kazandı!`}</h1>
        {s.forfeit != null && me !== null && (
          <p className="forfeit-note" data-testid="duel-forfeit">{s.forfeit === me ? 'Maçtan ayrıldığın için hükmen kaybettin.' : `${s.names[s.forfeit]} maçtan ayrıldığı için hükmen kazandın.`}</p>
        )}
        <div className="duel-final"><span className="p1">{s.names[0]}</span><b>{s.scores[0]} - {s.scores[1]}</b><span className="p2">{s.names[1]}</span></div>
        <div className="row center wrap">
          <button className="btn primary big" onClick={onReplay} disabled={iAsked || (net !== null && oppGone)} data-testid="duel-replay">
            {iAsked ? 'Rövanş isteği gönderildi…' : oppAsked ? 'Rövanşı kabul et' : 'Rövanş'}
          </button>
          <button className="btn ghost big" onClick={onHome}>{net ? 'Odadan çık' : 'Ana ekran'}</button>
        </div>
        {net && !oppGone && (iAsked || oppAsked) && <p className="hint" data-testid="duel-rematch-note">{iAsked ? `${opp !== null ? s.names[opp] : 'Rakibin'} kabul edince yeni maç başlar.` : `${opp !== null ? s.names[opp] : 'Rakibin'} rövanş istiyor.`}</p>}
        {net && oppGone && <p className="hint">Rakibin odadan ayrıldı; rövanş için yeni oda kurun.</p>}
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
