/**
 * "Yakın Olan Kazanır" çevrimiçi oyun ekranı (oda kodlu, iki ayrı cihaz).
 *
 * Lobi ve bekleme odası düellolarla ortaktır (src/components/OnlineDuel.tsx); bu bileşen yalnızca maçın kendisini gösterir.
 * Soru kartı, tahmin kutusu ve cevap ekranı yerel oyunla aynı bileşenlerdir (PlayScreen.tsx). Fark: iki oyuncu aynı anda
 * tahmin eder, rakibin tahmini cevap açıklanana dek görünmez; cevap birkaç saniye gösterilip kendiliğinden sonraki soruya geçilir.
 */
import { trackAch } from '../lib/achievements';
import { useEffect, useMemo, useRef, useState } from 'react';
import { confettiParty, sfx } from '../lib/fx';
import { formatNumber } from '../lib/number';
import type { NetState } from '../lib/duel/online';
import { QUIZ_GUESS_MS, QUIZ_RESULT_MS, quizError, type QuizRound, type QuizState, type Seat } from '../lib/quiz/engine';
import type { OnlineQuizSession } from '../lib/quiz/online';
import type { Question, RoundResult } from '../types';
import { Digit } from './common';
import { Countdown, useNow } from './Duel';
import { GuessInput } from './GuessInput';
import { SeatName, useSeatProfiles } from './Avatar';
import { useEconomy } from '../contexts/EconomyContext';
import { QuestionCard, Reveal } from './PlayScreen';
import { FreezeButton } from './Jokers';

const seatCls = (s: Seat) => (s === 0 ? 'p1' : 'p2');
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

function useQuiz(session: OnlineQuizSession): QuizState {
  const [s, setS] = useState(session.getState());
  useEffect(() => session.subscribe(setS), [session]);
  return s;
}
function useNet(session: OnlineQuizSession): NetState {
  const [n, setN] = useState(session.getNet());
  useEffect(() => session.subscribeNet(setN), [session]);
  return n;
}

/** Yerel oyunun cevap ekranı RoundResult bekler; girilmeyen tahmin 0 değeri + `missed` ile gösterilir. */
function toRoundResult(r: QuizRound, q: Question): { res: RoundResult; missed: [boolean, boolean] } {
  const g = (p: Seat) => ({ value: r.guesses[p] ?? 0, error: quizError(r.guesses[p], q.answer) });
  return {
    res: { round: r.round, question: q, guesses: [g(0), g(1)], winner: r.winner, points: r.points },
    missed: [r.guesses[0] === null, r.guesses[1] === null],
  };
}

export function QuizPlay({ session, onReplay, onHome, banner }: { session: OnlineQuizSession; onReplay: () => void; onHome: () => void; banner?: React.ReactNode }) {
  const s = useQuiz(session);
  const net = useNet(session);
  const now = useNow();
  const me = net.seat;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [s.round, s.phase]);
  if (s.phase === 'over') return <>{banner}<QuizOver s={s} net={net} session={session} onReplay={onReplay} onHome={onHome} /></>;
  const qid = s.qids[s.round - 1];
  const q = session.question(qid);
  return (
    <div className={`play quiz-online phase-${s.phase}`} data-testid="quiz-play" data-phase={s.phase}>
      {banner}
      <QuizBoard s={s} me={me} net={net} />
      {!q ? <p className="err panel">Bu soru cihazında bulunamadı. Sayfayı yenileyin.</p>
        : s.phase === 'guess' ? <GuessStage key={s.round} s={s} q={q} me={me} now={now} session={session} />
        : s.last && <ResultStage key={`r${s.round}`} s={s} q={q} now={now} />}
    </div>
  );
}

function QuizBoard({ s, me, net }: { s: QuizState; me: Seat; net: NetState }) {
  const you = (seat: Seat) => (me === seat ? <span className="duel-you">sen</span> : null);
  const sp = useSeatProfiles(net);
  return (
    <div className="scoreboard duel-board" aria-label="Skor tabelası">
      <div className="sb-team sb-left"><SeatName name={s.names[0]} p={sp?.[0]} side="left" />{you(0)}</div>
      <div className="sb-center">
        <div className="sb-digits" data-testid="quiz-score"><Digit v={s.scores[0]} /><span className="sb-sep">-</span><Digit v={s.scores[1]} /></div>
        <div className="sb-round">Soru {Math.min(s.round, s.qids.length)} / {s.qids.length}</div>
      </div>
      <div className="sb-team sb-right">{you(1)}<SeatName name={s.names[1]} p={sp?.[1]} side="right" /></div>
    </div>
  );
}

function GuessStage({ s, q, me, now, session }: { s: QuizState; q: Question; me: Seat; now: number; session: OnlineQuizSession }) {
  // Konuğa gelen durumda kendi tahmini de gizlidir; gönderdiğimiz değeri burada hatırlarız.
  const [mine, setMine] = useState<number | null>(null);
  const opp = other(me);
  const locked = s.locked[me];
  const oppLocked = s.locked[opp];
  const prevOpp = useRef(oppLocked);
  useEffect(() => { if (oppLocked && !prevOpp.current) sfx.tap(); prevOpp.current = oppLocked; }, [oppLocked]);
  const submit = (v: number) => { setMine(v); sfx.correct(); session.send({ type: 'guess', seat: me, value: v }); };
  return (
    <>
      <div className="quiz-timer-row">
        <Countdown deadline={s.deadline} total={QUIZ_GUESS_MS} now={now} label="sn kaldı" frozenUntil={s.frozenUntil} frozenBy={s.frozenBy !== undefined ? s.names[s.frozenBy] : undefined} />
        {!locked && <FreezeButton s={s} seat={me} round={s.round} onFreeze={() => session.send({ type: 'freeze', seat: me })} />}
      </div>
      <QuestionCard q={q} round={s.round} total={s.qids.length} />
      {!locked ? (
        <div className={`turn ${seatCls(me)}`} data-testid="quiz-guess">
          <GuessInput key={`${q.id}-${me}`} playerName={s.names[me]} unit={q.unit} onSubmit={submit}
            note="Kilitledikten sonra değiştiremezsin. Rakibin tahminini cevapla birlikte görürsün." />
        </div>
      ) : (
        <section className={`panel duel-wait quiz-locked ${seatCls(me)}`} data-testid="quiz-locked">
          <p className="kicker">Tahminin kilitlendi</p>
          {mine !== null && <p className="quiz-mine"><b className="nowrap">{formatNumber(mine, 4)}</b> {q.unit}</p>}
          {oppLocked ? <span>Cevap açıklanıyor…</span> : <span className="fx-loading">{s.names[opp]} düşünüyor…</span>}
        </section>
      )}
      <p className={`duel-opp-tries ${seatCls(opp)}`} aria-live="polite" data-testid="quiz-opp-status">
        <b>{s.names[opp]}</b> {oppLocked ? 'tahminini kilitledi. Tahmini cevapla birlikte açıklanacak.' : 'henüz tahmin girmedi.'}
      </p>
    </>
  );
}

function ResultStage({ s, q, now }: { s: QuizState; q: Question; now: number }) {
  const { res, missed } = useMemo(() => toRoundResult(s.last!, q), [s.last, q]);
  const isLast = s.round >= s.qids.length;
  // Buton yok: cevap QUIZ_RESULT_MS boyunca gösterilir, sonra ev sahibi kendiliğinden sonraki soruya geçer.
  const left = Math.max(0, Math.min(QUIZ_RESULT_MS, s.deadline - now));
  const sec = Math.ceil(left / 1000);
  const footer = (
    <div className="quiz-next quiz-auto" data-testid="quiz-auto-next" aria-live="polite">
      <div className="quiz-auto-bar" aria-hidden="true"><i style={{ width: `${(left / QUIZ_RESULT_MS) * 100}%` }} /></div>
      <p className="hint">{isLast ? 'Maç sonucu' : 'Sonraki soru'} {sec > 0 ? `${sec} sn içinde…` : 'geliyor…'}</p>
    </div>
  );
  return <Reveal r={res} names={s.names} isLast={isLast} onNext={() => {}} missed={missed} footer={footer} />;
}

function QuizOver({ s, net, session, onReplay, onHome }: { s: QuizState; net: NetState; session: OnlineQuizSession; onReplay: () => void; onHome: () => void }) {
  const me = net.seat;
  const opp = other(me);
  const lost = s.winner !== null && s.winner !== me;
  const { award } = useEconomy();
  useEffect(() => {
    award(s.winner === null ? 'online-draw' : s.winner === me ? 'online-win' : 'online-lose');
    trackAch({ k: 'online', mode: 'yakin', result: s.winner === null ? 'draw' : s.winner === me ? 'win' : 'lose' });
    if (lost) { sfx.wrong(); return; }
    sfx.win();
    if (s.winner !== null) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const iAsked = net.rematch[me];
  const oppAsked = net.rematch[opp];
  const oppGone = net.ended !== null || (net.opponent !== null && !net.opponent.present);
  const exact = (p: Seat) => s.history.filter((r) => r.points[p] === 2).length;
  return (
    <div className="end quiz-over" data-testid="quiz-over">
      <section className={`trophy${s.winner === null ? '' : ' ' + seatCls(s.winner)}`}>
        <p className="kicker">Yakın Olan Kazanır · Online · Maç sonu</p>
        <h1 data-testid="quiz-winner">{s.winner === null ? 'Berabere!' : s.winner === me ? 'Kazandın!' : `${s.names[s.winner]} kazandı!`}</h1>
        <div className="final-score">
          <span className={`fs-name p1${s.winner === 0 ? ' w' : ''}`}>{s.names[0]}</span>
          <b className="fs-num">{s.scores[0]}</b><span className="fs-sep">-</span><b className="fs-num">{s.scores[1]}</b>
          <span className={`fs-name p2${s.winner === 1 ? ' w' : ''}`}>{s.names[1]}</span>
        </div>
        {s.forfeit != null && (
          <p className="forfeit-note" data-testid="quiz-forfeit">{s.forfeit === me ? 'Maçtan ayrıldığın için hükmen kaybettin.' : `${s.names[s.forfeit]} maçtan ayrıldığı için hükmen kazandın.`}</p>
        )}
        <p className="muted">{s.history.length} soru · tam isabet {exact(0)} - {exact(1)} · tam isabet 2, en yakın tahmin 1 puan</p>
        <div className="row center wrap">
          <button className="btn primary big" onClick={onReplay} disabled={iAsked || oppGone} data-testid="quiz-replay">
            {iAsked ? 'Rövanş isteği gönderildi…' : oppAsked ? 'Rövanşı kabul et' : 'Rövanş'}
          </button>
          <button className="btn ghost big" onClick={onHome}>Odadan çık</button>
        </div>
        {!oppGone && (iAsked || oppAsked) && <p className="hint" data-testid="quiz-rematch-note">{iAsked ? `${s.names[opp]} kabul edince yeni sorularla maç başlar.` : `${s.names[opp]} rövanş istiyor.`}</p>}
        {oppGone && <p className="hint">Rakibin odadan ayrıldı; rövanş için yeni oda kurun.</p>}
      </section>
      <section className="panel">
        <h2>Soru soru</h2>
        <ol className="quiz-rounds">
          {s.history.map((r) => {
            const q = session.question(r.qid);
            if (!q) return null;
            return (
              <li key={r.round}>
                <p className="quiz-r-q"><span className="duel-r-n">{r.round}</span> {q.text}</p>
                <p className="quiz-r-a">Doğru cevap: <b className="nowrap">{formatNumber(q.answer, 4)} {q.unit}</b></p>
                <div className="quiz-r-g">
                  {([0, 1] as const).map((p) => (
                    <span key={p} className={`${seatCls(p)}${r.winner === p ? ' win' : ''}`}>
                      {s.names[p]}: <b>{r.guesses[p] === null ? 'tahmin yok' : formatNumber(r.guesses[p] as number, 4)}</b> <em>+{r.points[p]}</em>
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
