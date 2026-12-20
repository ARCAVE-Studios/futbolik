/**
 * Saatli Bomba online oyun ekranı (oda kodu ya da "Rakip bul"; lobi src/components/OnlineDuel.tsx).
 * Kurallar src/lib/bomba.ts, çevrimiçi oturum src/lib/bombaOnline.ts. Cevapları ev sahibi değerlendirir; sonuç iki
 * ekranda aynı anda açılır. Süre ev sahibi saatine göredir (oturum konuğun saat farkını düzeltir).
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca tipografi ve renk.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useRef, useState } from 'react';
import { confettiParty, sfx } from '../lib/fx';
import { useEconomy } from '../contexts/EconomyContext';
import { BOMBA_RESULT_MS, type BombaNetState, type OnlineBombaSession } from '../lib/bombaOnline';
import type { NetState } from '../lib/duel/online';
import type { Seat } from '../lib/bomba';
import { useNow } from './Duel';
import { BombaInput, BombaRoundEnd, BombaStage, seatCls, type BombaFlash } from './Bomba';

function useBombaState(session: OnlineBombaSession): BombaNetState {
  const [s, setS] = useState(() => session.full());
  useEffect(() => session.subscribe(() => setS(session.full())), [session]);
  return s;
}

export function BombaOnlinePlay({ session, banner, onReplay, onHome }: { session: OnlineBombaSession; banner?: React.ReactNode; onReplay: () => void; onHome: () => void }) {
  const s = useBombaState(session);
  const [net, setNet] = useState<NetState>(() => session.getNet());
  useEffect(() => session.subscribeNet(setNet), [session]);
  const me = session.seats[0];
  const m = s.match;
  const r = m.round;
  const playing = s.phase === 'play';
  const myTurn = playing && r.turn === me;
  const now = useNow(100);
  const [flash, setFlash] = useState<BombaFlash | null>(null);

  useEffect(() => { setFlash(null); }, [s.round]);

  // Son olay (iki ekranda aynı anda): uyarı ve ses
  const lastN = useRef(s.last?.n ?? 0);
  useEffect(() => {
    const ev = s.last;
    if (!ev || ev.n === lastN.current) return;
    lastN.current = ev.n;
    const fb = ev.fb;
    // Belirsiz ad / söylenmiş futbolcu uyarısı yalnızca yazana gösterilir
    if ((fb.kind === 'ambiguous' || fb.kind === 'used') && ev.seat !== me) return;
    setFlash({ fb: fb.kind === 'timeout' ? { kind: 'timeout', seat: ev.seat } : fb, n: ev.n });
    if (fb.kind === 'correct') (ev.seat === me ? sfx.correct : sfx.reveal)();
    else if (fb.kind === 'ambiguous' || fb.kind === 'used') sfx.wrong();
  }, [s.last?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (s.phase === 'over') return <>{banner}<BombaOnlineOver s={s} net={net} me={me} onReplay={onReplay} onHome={onHome} /></>;

  // Sırası gelen oyuncunun kalan süresi durumun bitiş anından (bu ekranın saatine çevrilmiş) hesaplanır
  const left: [number, number] = [r.bank[0], r.bank[1]];
  if (playing) left[r.turn] = Math.max(0, s.deadline - now);
  const resultLeft = Math.max(0, s.deadline - now);
  const used = new Set(r.chain.map((c) => c.playerId));
  const waiting = !!net && net.ready[me] && !net.ready[me === 0 ? 1 : 0];

  return (
    <div className="bomba-online" data-testid="bomba-online" data-phase={s.phase}>
      {banner}
      <BombaStage m={m} names={s.names} left={left} me={me} flash={flash}>
        {myTurn && <BombaInput key={`${s.round}-${r.chain.length}`} seat={me} used={used} label="Bomba sende! Kritere uyan bir futbolcu yaz"
          onSubmit={(text, pickedId) => session.send({ type: 'answer', seat: me, text, pickedId })} />}
        {playing && !myTurn && <p className={`bb-wait ${seatCls(r.turn)}`} data-testid="bomba-wait"><b>{s.names[r.turn]}</b> düşünüyor… Sıra sana geçince hazır ol!</p>}
        {s.phase === 'result' && r.boom && (
          <BombaRoundEnd m={m} names={s.names} me={me}>
            <div className="xox-end-btns">
              <button type="button" className="btn primary" onClick={() => session.send({ type: 'next' })} disabled={waiting} data-testid="bomba-next">
                {waiting ? 'Rakip bekleniyor…' : 'Sonraki raund'} <span className="duel-auto">({Math.ceil(Math.min(resultLeft, BOMBA_RESULT_MS) / 1000)} sn)</span>
              </button>
            </div>
            <p className="hint">İkiniz de hazır olunca ya da süre dolunca yeni kriter gelir.</p>
          </BombaRoundEnd>
        )}
      </BombaStage>
    </div>
  );
}

function BombaOnlineOver({ s, net, me, onReplay, onHome }: { s: BombaNetState; net: NetState | null; me: Seat; onReplay: () => void; onHome: () => void }) {
  const { award } = useEconomy();
  const won = s.winner === me;
  useEffect(() => {
    // Maç ödülü (bileşen her maç sonunda bir kez açılır; rövanş yeni bir maç sonudur)
    award(s.winner === null ? 'online-draw' : won ? 'online-win' : 'online-lose');
    trackAch({ k: 'online', mode: 'bomba', result: s.winner === null ? 'draw' : won ? 'win' : 'lose' });
    if (s.match.round.boom && s.forfeit == null) sfx.boom();
    if (s.winner !== null && !won) { sfx.wrong(); return; }
    sfx.fanfare();
    if (won) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const opp: Seat = me === 0 ? 1 : 0;
  const iAsked = !!net && net.rematch[me];
  const oppAsked = !!net && net.rematch[opp];
  const oppGone = !!net && (net.ended !== null || (net.opponent !== null && !net.opponent.present));
  const m = s.match;
  const r = m.round;
  return (
    <div className="bomba tone-ember" data-testid="bomba-over">
      {r.boom && s.forfeit == null ? (
        <BombaRoundEnd m={m} names={s.names} me={me}>
          <OverButtons iAsked={iAsked} oppAsked={oppAsked} oppGone={oppGone} onReplay={onReplay} onHome={onHome} oppName={s.names[opp]} />
        </BombaRoundEnd>
      ) : (
        <section className={`panel bb-end${s.winner !== null ? ` ${seatCls(s.winner)}` : ''}`} aria-live="polite">
          <h2 data-testid="bomba-winner">{s.winner === null ? 'Berabere' : won ? 'Maçı kazandın!' : `${s.names[s.winner]} maçı kazandı`}</h2>
          {s.forfeit != null && <p className="forfeit-note" data-testid="bomba-forfeit">{s.forfeit === me ? 'Maçtan ayrıldığın için hükmen kaybettin.' : `${s.names[s.forfeit]} maçtan ayrıldığı için hükmen kazandın.`}</p>}
          <p className="bb-score-line">Skor <b>{m.score[0]} - {m.score[1]}</b></p>
          <OverButtons iAsked={iAsked} oppAsked={oppAsked} oppGone={oppGone} onReplay={onReplay} onHome={onHome} oppName={s.names[opp]} />
        </section>
      )}
    </div>
  );
}

function OverButtons({ iAsked, oppAsked, oppGone, onReplay, onHome, oppName }: { iAsked: boolean; oppAsked: boolean; oppGone: boolean; onReplay: () => void; onHome: () => void; oppName: string }) {
  return (
    <>
      <div className="xox-end-btns">
        <button type="button" className="btn primary" onClick={onReplay} disabled={iAsked || oppGone} data-testid="bomba-rematch">
          {iAsked ? 'Rövanş isteği gönderildi…' : oppAsked ? 'Rövanşı kabul et' : 'Rövanş'}
        </button>
        <button type="button" className="btn ghost" onClick={onHome} data-testid="bomba-leave">Odadan çık</button>
      </div>
      {!oppGone && (iAsked || oppAsked) && <p className="hint">{iAsked ? `${oppName} kabul edince yeni maç başlar.` : `${oppName} rövanş istiyor.`}</p>}
      {oppGone && <p className="hint">Rakibin odadan ayrıldı; rövanş için yeni oda kurun.</p>}
    </>
  );
}
