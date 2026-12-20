/**
 * Futbol X-O-X online oyun ekranı (oda kodu ya da "Rakip bul"; lobi src/components/OnlineDuel.tsx).
 * Kurallar src/lib/xox.ts, çevrimiçi oturum src/lib/xoxOnline.ts. Ev sahibi X, konuk O.
 *
 * Eşzamanlılık: sırası gelen oyuncunun seçtiği kare rakibin ekranında anında işaretlenir; cevabın sonucu ev sahibinde
 * değerlendirilir ve iki ekranda aynı anda açılır (aynı durum mesajıyla).
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useRef, useState } from 'react';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import { useEconomy } from '../contexts/EconomyContext';
import { DIFFICULTY_LABEL, MARK, STUCK_TURNS, catLabel, sampleAnswers, usedPlayers, type Seat, type XoxFeedback } from '../lib/xox';
import { XOX_RESULT_MS, type OnlineXoxSession, type XoxNetState } from '../lib/xoxOnline';
import type { NetState } from '../lib/duel/online';
import { useNow } from './Duel';
import { reportXoxResult } from '../lib/xoxBoard';
import { AnswerBox, FlashLine, Head, seatCls, type Flash } from './Xox';

function useXoxState(session: OnlineXoxSession): XoxNetState {
  const [s, setS] = useState(() => session.full());
  useEffect(() => session.subscribe(() => setS(session.full())), [session]);
  return s;
}

export function XoxOnlinePlay({ session, banner, onReplay, onHome }: { session: OnlineXoxSession; banner?: React.ReactNode; onReplay: () => void; onHome: () => void }) {
  const s = useXoxState(session);
  const [net, setNet] = useState<NetState>(() => session.getNet());
  useEffect(() => session.subscribeNet(setNet), [session]);
  const me = session.seats[0];
  const opp: Seat = me === 0 ? 1 : 0;
  const world = session.world;
  const m = s.match;
  const g = m.game;
  const names = s.names;
  const playing = s.phase === 'play';
  const myTurn = playing && g.turn === me;
  const now = useNow();
  const boardRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [reveal, setReveal] = useState(false);

  // Sıra ya da tahta değişince kendi seçimimizi bırak
  useEffect(() => { setSel(null); }, [g.turn, g.moves.length, s.round, s.phase]);
  useEffect(() => { setReveal(false); }, [s.round]);

  const choose = (cell: number | null) => {
    if (!myTurn) return;
    setSel(cell);
    session.send({ type: 'select', seat: me, cell });
  };

  // Son olay (iki ekranda aynı anda): uyarı, ses, sallama
  const lastN = useRef(s.last?.n ?? 0);
  useEffect(() => {
    const ev = s.last;
    if (!ev || ev.n === lastN.current) return;
    lastN.current = ev.n;
    const fb = ev.fb;
    // Belirsiz ad / kullanılmış futbolcu uyarısı yalnızca yazana gösterilir
    if ((fb.kind === 'ambiguous' || fb.kind === 'used') && ev.seat !== me) return;
    setFlash({ fb: fb.kind === 'timeout' ? { kind: 'timeout', seat: ev.seat } : fb.kind === 'pass' ? { kind: 'pass', seat: ev.seat } : (fb as XoxFeedback), n: ev.n });
    if (fb.kind === 'correct') (ev.seat === me ? sfx.correct : sfx.reveal)();
    else if (fb.kind === 'wrong' || fb.kind === 'timeout') {
      sfx.wrong();
      if (fb.kind === 'wrong') pulseClass(boardRef.current?.querySelector(`[data-cell="${fb.cell}"]`), 'fx-shake', 520);
    }
  }, [s.last?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Oyun bitti: kutlama (maç sonu ekranı ayrıca)
  const ended = s.phase !== 'play';
  useEffect(() => {
    if (s.phase !== 'result' || !g.result) return;
    if (g.result.winner === me) { sfx.perfect(); confettiBurst(boardRef.current); }
    else if (g.result.winner !== null) sfx.wrong();
  }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps

  if (s.phase === 'over') return <>{banner}<XoxOnlineOver s={s} net={net} me={me} onReplay={onReplay} onHome={onHome} /></>;

  const winLine = g.result?.line || [];
  const left = Math.max(0, s.deadline - now);
  const total = playing ? m.settings.turnSec * 1000 : XOX_RESULT_MS;
  const used = usedPlayers(g);
  const oppSel = playing && !myTurn ? s.sel : null;
  const shownSel = myTurn ? sel : null;
  const submit = (text: string, pickedId: string | null) => { if (shownSel !== null) session.send({ type: 'answer', seat: me, cell: shownSel, text, pickedId }); };

  return (
    <div className="xox xox-online tone-pitch" data-testid="xox-online" data-phase={s.phase}>
      {banner}
      <div className="xox-score">
        <div className={`xox-side p1${playing && g.turn === 0 ? ' on' : ''}`} data-testid="xox-side-0">
          <b className="xox-mk p1">X</b><span>{names[0]}</span><strong>{m.score[0]}</strong>
        </div>
        <div className="xox-mid"><span>{m.settings.target > 1 ? `${m.number}. oyun` : 'Tek oyun'}</span><small className="xox-you-line" data-testid="xox-me">Sen: <b className={`xox-mk ${seatCls(me)}`}>{MARK[me]}</b></small><small>{DIFFICULTY_LABEL[m.settings.difficulty]}{m.settings.target > 1 ? ` · ${m.settings.target} galibiyet` : ''}</small></div>
        <div className={`xox-side p2${playing && g.turn === 1 ? ' on' : ''}`} data-testid="xox-side-1">
          <strong>{m.score[1]}</strong><span>{names[1]}</span><b className="xox-mk p2">O</b>
        </div>
      </div>

      {playing && (
        <div className={`xox-turn ${seatCls(g.turn)}`} data-testid="xox-turn" data-mine={myTurn ? 'true' : undefined}>
          <p>{myTurn ? <><b>Sıra sende</b> <span className={`xox-mk ${seatCls(me)}`}>{MARK[me]}</span></> : <><b>{names[g.turn]}</b> oynuyor <span className={`xox-mk ${seatCls(g.turn)}`}>{MARK[g.turn]}</span></>}</p>
          <span className={`xox-sec${left <= 5000 ? ' low' : ''}`} data-testid="xox-sec">{Math.ceil(left / 1000)} sn</span>
          {myTurn && <button type="button" className="btn ghost sm" onClick={() => session.send({ type: 'pass', seat: me })} data-testid="xox-pass">Pas geç</button>}
          <i className="xox-timebar" style={{ transform: `scaleX(${total ? Math.min(1, left / total) : 0})` }} aria-hidden="true" />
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
              const canPick = myTurn && !cell;
              const theirs = oppSel === idx;
              return (
                <button key={idx} type="button" data-cell={idx} data-testid={`xox-cell-${idx}`} data-opp-sel={theirs ? 'true' : undefined}
                  className={`xox-cell${cell ? ` mark ${seatCls(cell.seat)}` : ''}${shownSel === idx ? ' sel' : ''}${theirs ? ` opp-sel ${seatCls(opp)}` : ''}${win ? ' win' : ''}${!canPick ? ' locked' : ''}`}
                  onClick={() => canPick && choose(shownSel === idx ? null : idx)} disabled={!canPick}
                  aria-label={`${catLabel(r)} × ${catLabel(g.board.cols[ci])}${cell ? `: ${MARK[cell.seat]}, ${world.pool.byId.get(cell.playerId)?.name}` : theirs ? ': rakibin seçtiği kare' : ''}`}>
                  {cell ? (
                    <>
                      <b className="xox-big">{MARK[cell.seat]}</b>
                      <span className="xox-who">{world.pool.byId.get(cell.playerId)?.name}</span>
                    </>
                  ) : reveal ? (
                    <span className="xox-rev">{sampleAnswers(world, g, idx, 2).map((n) => <i key={n}>{n}</i>)}</span>
                  ) : theirs ? <span className="xox-think" aria-hidden="true">…</span> : <span className="xox-plus" aria-hidden="true">+</span>}
                  {reveal && <small className="xox-cnt">{g.board.answers[idx].length} cevap</small>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {flash && <FlashLine key={flash.n} flash={flash} names={names} g={g} me={me} />}

      {myTurn && shownSel !== null && (
        <AnswerBox key={`${shownSel}-${g.moves.length}-${s.last?.n ?? 0}`} cell={shownSel} match={m} world={world} used={used} onSubmit={submit} onCancel={() => choose(null)} />
      )}
      {myTurn && shownSel === null && <p className="xox-hint">Bir kare seç, sonra o karenin satırına ve sütununa uyan futbolcuyu yaz. Seçtiğin kareyi rakibin de görür.</p>}
      {playing && !myTurn && (
        <p className="xox-hint" data-testid="xox-wait">{oppSel !== null
          ? <><b>{names[g.turn]}</b> {catLabel(g.board.rows[Math.floor(oppSel / 3)])} × {catLabel(g.board.cols[oppSel % 3])} karesini seçti, cevap yazıyor…</>
          : <><b>{names[g.turn]}</b> kare seçiyor…</>}</p>
      )}

      {s.phase === 'result' && g.result && (
        <XoxOnlineResult s={s} net={net} me={me} left={left} reveal={reveal} onReveal={() => setReveal((v) => !v)} onNext={() => session.send({ type: 'next' })} />
      )}
    </div>
  );
}

function XoxOnlineResult({ s, net, me, left, reveal, onReveal, onNext }: { s: XoxNetState; net: NetState | null; me: Seat; left: number; reveal: boolean; onReveal: () => void; onNext: () => void }) {
  const g = s.match.game;
  const res = g.result!;
  const names = s.names;
  const title = res.winner === me ? 'Bu oyunu kazandın!' : res.winner !== null ? `${names[res.winner]} bu oyunu kazandı` : res.reason === 'stuck' ? 'Tahta kilitlendi: berabere' : 'Berabere!';
  const sub = res.reason === 'stuck' ? `Üst üste ${STUCK_TURNS} hamlede kimse kare alamadı.` : res.reason === 'full' ? 'Bütün kareler doldu, üçlü dizilen olmadı.' : '';
  const waiting = !!net && net.ready[me] && !net.ready[me === 0 ? 1 : 0];
  const oppReady = !!net && !net.ready[me] && net.ready[me === 0 ? 1 : 0];
  return (
    <section className={`panel xox-end${res.winner !== null ? ` ${seatCls(res.winner)}` : ''}`} data-testid="xox-end" aria-live="polite">
      {res.winner !== null && <b className={`xox-mk big ${seatCls(res.winner)}`}>{MARK[res.winner]}</b>}
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      <p>Skor {s.match.score[0]} - {s.match.score[1]} · Maç {s.match.settings.target} galibiyete. Sıradaki oyunu {names[g.starter === 0 ? 1 : 0]} başlatır.</p>
      <div className="xox-end-btns">
        <button type="button" className="btn primary" onClick={onNext} disabled={waiting} data-testid="xox-next">
          {waiting ? 'Rakip bekleniyor…' : 'Sonraki oyun'} <span className="duel-auto">({Math.ceil(left / 1000)} sn)</span>
        </button>
        <button type="button" className="btn ghost" onClick={onReveal} data-testid="xox-reveal">{reveal ? 'Cevapları gizle' : 'Olası cevaplar'}</button>
      </div>
      {oppReady && <p className="hint">Rakibin hazır.</p>}
      <p className="hint">İkiniz de hazır olunca ya da süre dolunca yeni tahta gelir.</p>
    </section>
  );
}

function XoxOnlineOver({ s, net, me, onReplay, onHome }: { s: XoxNetState; net: NetState | null; me: Seat; onReplay: () => void; onHome: () => void }) {
  const { award } = useEconomy();
  const won = s.winner === me;
  useEffect(() => {
    // Maç ödülü (bileşen her maç sonunda bir kez açılır; rövanş yeni bir maç sonudur)
    award(s.winner === null ? 'online-draw' : won ? 'online-win' : 'online-lose');
    trackAch({ k: 'online', mode: 'xox', result: s.winner === null ? 'draw' : won ? 'win' : 'lose' });
    // Online liderlik tablosu: iki oyuncu da kendi sonucunu bildirir (sunucu çelişmeyenleri sayar)
    if (net) void reportXoxResult(net.code, net.game, s.winner === null ? 'draw' : won ? 'win' : 'lose');
    if (s.winner !== null && !won) { sfx.wrong(); return; }
    sfx.fanfare();
    if (won) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const opp: Seat = me === 0 ? 1 : 0;
  const iAsked = !!net && net.rematch[me];
  const oppAsked = !!net && net.rematch[opp];
  const oppGone = !!net && (net.ended !== null || (net.opponent !== null && !net.opponent.present));
  const m = s.match;
  return (
    <div className="xox tone-pitch" data-testid="xox-over">
      <section className={`panel xox-end${s.winner !== null ? ` ${seatCls(s.winner)}` : ''}`} aria-live="polite">
        {s.winner !== null && <b className={`xox-mk big ${seatCls(s.winner)}`}>{MARK[s.winner]}</b>}
        <h2 data-testid="xox-winner">{s.winner === null ? 'Berabere' : won ? 'Maçı kazandın!' : `${s.names[s.winner]} maçı kazandı`}</h2>
        {s.forfeit != null && <p className="forfeit-note" data-testid="xox-forfeit">{s.forfeit === me ? 'Maçtan ayrıldığın için hükmen kaybettin.' : `${s.names[s.forfeit]} maçtan ayrıldığı için hükmen kazandın.`}</p>}
        <p>Skor {m.score[0]} - {m.score[1]}{m.draws ? ` (${m.draws} beraberlik)` : ''}</p>
        <div className="xox-end-btns">
          <button type="button" className="btn primary" onClick={onReplay} disabled={iAsked || oppGone} data-testid="xox-rematch">
            {iAsked ? 'Rövanş isteği gönderildi…' : oppAsked ? 'Rövanşı kabul et' : 'Rövanş'}
          </button>
          <button type="button" className="btn ghost" onClick={onHome} data-testid="xox-leave">Odadan çık</button>
        </div>
        {!oppGone && (iAsked || oppAsked) && <p className="hint">{iAsked ? `${s.names[opp]} kabul edince yeni maç başlar.` : `${s.names[opp]} rövanş istiyor.`}</p>}
        {oppGone && <p className="hint">Rakibin odadan ayrıldı; rövanş için yeni oda kurun.</p>}
      </section>
    </div>
  );
}
