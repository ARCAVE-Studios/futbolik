import { useEffect, useRef, useState } from 'react';
import { confettiBurst, sfx } from '../lib/fx';
import type { Question, RoundResult } from '../types';
import { formatNumber } from '../lib/number';
import { Badges } from './common';
import { GuessInput } from './GuessInput';

export type Phase = 'guess0' | 'handoff' | 'guess1' | 'reveal';

export function QuestionCard({ q, round, total }: { q: Question; round: number; total: number }) {
  return (
    <article className="qcard" key={q.id}>
      <div className="qcard-top">
        <Badges q={q} />
        <span className="qnum">Soru {round}/{total}</span>
      </div>
      <h2 className="qtext">{q.text}</h2>
      <p className="qunit">Cevap birimi: <b>{q.unit}</b></p>
      {q.measure && <p className="qmeasure"><span>Ölçüm:</span> {q.measure}</p>}
    </article>
  );
}

export function Handoff({ to, onReady }: { to: string; onReady: () => void }) {
  return (
    <div className="handoff" role="dialog" aria-modal="true" aria-label="Sıra diğer oyuncuda">
      <div className="handoff-inner">
        <div className="lock" aria-hidden="true">
          <svg viewBox="0 0 48 48"><rect x="10" y="21" width="28" height="21" rx="4" fill="currentColor" /><path d="M16 21v-6a8 8 0 0 1 16 0v6" fill="none" stroke="currentColor" strokeWidth="4" /></svg>
        </div>
        <p className="kicker">Tahmin kilitlendi ve gizlendi</p>
        <h2>Sıra diğer oyuncuda</h2>
        <p className="lede">Cihazı <b>{to}</b> adlı oyuncuya ver. Hazır olduğunda devam etsin.</p>
        <button className="btn primary big" onClick={onReady} autoFocus>Ben {to}, hazırım</button>
      </div>
    </div>
  );
}

function useCountUp(target: number, ms = 1100) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setV(target); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(p === 1 ? target : target * e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function decimalsOf(n: number) { const s = String(n); return s.includes('.') ? s.split('.')[1].length : 0; }

function NumberLine({ r, names, missed }: { r: RoundResult; names: [string, string]; missed?: [boolean, boolean] }) {
  const a = r.question.answer;
  const has = (p: 0 | 1) => !missed?.[p];
  const vals = [a, ...([0, 1] as const).filter(has).map((p) => r.guesses[p].value)];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(a) * 0.1);
  lo -= pad; hi += pad;
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className="nline" aria-hidden="true">
      <div className="nline-track" />
      {has(0) && <div className="nline-err p1" style={{ left: pos(Math.min(a, r.guesses[0].value)), width: `calc(${pos(Math.max(a, r.guesses[0].value))} - ${pos(Math.min(a, r.guesses[0].value))})` }} />}
      {has(1) && <div className="nline-err p2" style={{ left: pos(Math.min(a, r.guesses[1].value)), width: `calc(${pos(Math.max(a, r.guesses[1].value))} - ${pos(Math.min(a, r.guesses[1].value))})` }} />}
      <div className="nmark ans" style={{ left: pos(a) }}><span>Doğru</span></div>
      {has(0) && <div className="nmark p1" style={{ left: pos(r.guesses[0].value) }}><span>{names[0]}</span></div>}
      {has(1) && <div className="nmark p2" style={{ left: pos(r.guesses[1].value) }}><span>{names[1]}</span></div>}
    </div>
  );
}

/**
 * Cevabın açıklandığı ekran. Çevrimiçi oyunda (src/components/OnlineQuiz.tsx) `missed` süresi dolup tahmin girmeyen
 * oyuncuyu, `footer` da "Sonraki soru" düğmesinin yerine geçen hazır/bekleme alanını verir.
 */
export function Reveal({ r, names, isLast, onNext, missed, footer }: { r: RoundResult; names: [string, string]; isLast: boolean; onNext: () => void; missed?: [boolean, boolean]; footer?: React.ReactNode }) {
  const q = r.question;
  const shown = useCountUp(q.answer);
  const dec = decimalsOf(q.answer);
  const [settled, setSettled] = useState(false);
  useEffect(() => { sfx.next(); const t = setTimeout(() => setSettled(true), 1150); return () => clearTimeout(t); }, []);
  const anyExact = r.guesses.some((g) => g.error === 0);
  const guessesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!settled) return;
    if (anyExact) sfx.perfect(); else if (r.winner !== null) sfx.correct(); else sfx.reveal();
    const box = guessesRef.current;
    if (!box) return;
    const t = setTimeout(() => {
      r.guesses.forEach((g, p) => {
        if (g.error === 0) confettiBurst(box.children[p], 70);
        else if (r.winner === p) confettiBurst(box.children[p], 34);
      });
    }, 120);
    return () => clearTimeout(t);
  }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  const bothExact = r.guesses[0].error === 0 && r.guesses[1].error === 0;
  const verdict = bothExact
    ? 'İkiniz de tam isabet! İkinize de +2 puan.'
    : missed?.[0] && missed?.[1]
      ? 'Süre doldu, ikiniz de tahmin girmediniz. Kimse puan almadı.'
    : r.winner === null
      ? 'Uzaklıklar eşit: raund berabere, kimse puan almadı.'
      : missed?.[r.winner === 0 ? 1 : 0] && r.guesses[r.winner].error !== 0
        ? `${names[r.winner === 0 ? 1 : 0]} süresinde tahmin girmedi; ${names[r.winner]} +1 aldı.`
      : r.guesses[r.winner].error === 0
        ? `${names[r.winner]} tam isabet yaptı (+2)`
        : `${names[r.winner]} daha yakın tahmin etti (+1)`;
  return (
    <div className="reveal">
      <div className="answer-box">
        <p className="kicker">Doğru cevap</p>
        <p className="answer-num"><span className="nowrap">{formatNumber(settled ? q.answer : shown, settled ? 4 : dec)}</span> <span className="answer-unit">{q.unit}</span></p>
      </div>

      <div className={`after${settled ? ' in' : ''}`}>
        <NumberLine r={r} names={names} missed={missed} />
        <div className="guesses" ref={guessesRef}>
          {([0, 1] as const).map((p) => {
            const g = r.guesses[p];
            const win = r.winner === p;
            const exact = g.error === 0;
            return (
              <div key={p} className={`gcard p${p + 1}${win ? ' win' : ''}${exact ? ' exact' : ''}`}>
                {exact && <div className="burst" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--i' as string]: i } as React.CSSProperties} />)}</div>}
                <div className="gname">{names[p]}{win && <span className="wtag">Kazandı</span>}{r.winner === null && <span className="wtag tie">Berabere</span>}<span className={`ptag${r.points[p] ? ' on' : ''}`}>+{r.points[p]}</span></div>
                {missed?.[p] ? (
                  <><div className="gval missed">Tahmin yok</div><div className="gerr">Süre doldu</div></>
                ) : (
                  <>
                    <div className="gval"><span className="nowrap">{formatNumber(g.value, 4)}</span> <small>{q.unit}</small></div>
                    <div className="gerr">{exact ? <b className="exact-text">TAM İSABET</b> : <>Fark: <b className="nowrap">{formatNumber(g.error, 4)} {q.unit}</b></>}</div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className={`verdict${r.winner === null ? ' tie' : ''}${anyExact ? ' glow' : ''}`} role="status">{verdict}</p>

        <div className="source">
          {q.measure && <p><b>Ölçüm tanımı:</b> {q.measure}</p>}
          {q.explanation && <p><b>Nasıl hesaplandı?</b> {q.explanation}</p>}
          <p className="src-line">
            <span>Kaynak: <a href={q.sourceUrl} target="_blank" rel="noopener noreferrer">{q.sourceName}</a></span>
            <span className="muted">Veri tarihi: {q.validAsOf}</span>
          </p>
        </div>
        {footer ?? <button className="btn primary big" onClick={onNext} autoFocus>{isLast ? 'Sonuçları gör' : 'Sonraki soru'}</button>}
      </div>
    </div>
  );
}

export function PlayScreen({ q, round, total, names, phase, result, onGuess, onReady, onNext }: {
  q: Question; round: number; total: number; names: [string, string]; phase: Phase; result: RoundResult | null;
  onGuess: (p: 0 | 1, v: number) => void; onReady: () => void; onNext: () => void;
}) {
  return (
    <div className="play">
      <QuestionCard q={q} round={round} total={total} />
      {phase === 'guess0' && <div className="turn p1"><GuessInput key={`${q.id}-0`} playerName={names[0]} unit={q.unit} onSubmit={(v) => onGuess(0, v)} /></div>}
      {phase === 'handoff' && <Handoff to={names[1]} onReady={onReady} />}
      {phase === 'guess1' && <div className="turn p2"><GuessInput key={`${q.id}-1`} playerName={names[1]} unit={q.unit} onSubmit={(v) => onGuess(1, v)} /></div>}
      {phase === 'reveal' && result && <Reveal key={q.id} r={result} names={names} isLast={round >= total} onNext={onNext} />}
    </div>
  );
}
