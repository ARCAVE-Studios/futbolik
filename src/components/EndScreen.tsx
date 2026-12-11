import { useEffect } from 'react';
import { confettiParty, sfx } from '../lib/fx';
import { Counter } from './common';
import type { RoundResult } from '../types';
import { totals, playerStats, accuracy } from '../lib/game';
import { formatNumber } from '../lib/number';

export function EndScreen({ names, results, onReplay, onNewSetup, daily }: { names: [string, string]; results: RoundResult[]; onReplay: () => void; onNewSetup: () => void; daily?: boolean }) {
  const sc = totals(results);
  const winner = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
  useEffect(() => { sfx.win(); if (winner !== null) { const t = setTimeout(confettiParty, 250); return () => clearTimeout(t); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = [playerStats(results, 0), playerStats(results, 1)];
  const ties = results.filter((r) => r.winner === null).length;
  const rows: { label: string; v: (i: 0 | 1) => string; better: 'high' | 'low' }[] = [
    { label: 'Kazanılan raund', v: (i) => String(st[i].wins), better: 'high' },
    { label: 'Tam isabet', v: (i) => String(st[i].exact), better: 'high' },
    { label: 'Ortalama doğruluk', v: (i) => `%${formatNumber(st[i].avgAccuracy, 1)}`, better: 'high' },
    { label: 'Ortalama hata (cevaba göre)', v: (i) => `%${formatNumber(st[i].avgRelError, 1)}`, better: 'low' },
  ];
  const raw = (label: string, i: 0 | 1) => {
    const s = st[i];
    return label.startsWith('Kazanılan') ? s.wins : label.startsWith('Tam') ? s.exact : label.startsWith('Ortalama doğ') ? s.avgAccuracy : s.avgRelError;
  };
  return (
    <div className="end">
      <section className="trophy">
        <p className="kicker">{daily ? 'Günün Meydan Okuması · Maç sonu' : 'Maç sonu'}</p>
        <h1>{winner === null ? 'Berabere!' : `${names[winner]} kazandı!`}</h1>
        <div className="final-score">
          <span className={`fs-name p1${winner === 0 ? ' w' : ''}`}>{names[0]}</span>
          <Counter className="fs-num" v={sc[0]} /><span className="fs-sep">-</span><Counter className="fs-num" v={sc[1]} />
          <span className={`fs-name p2${winner === 1 ? ' w' : ''}`}>{names[1]}</span>
        </div>
        <p className="muted">{results.length} raund · {ties} beraberlik · tam isabet 2, en yakın tahmin 1 puan</p>
      </section>

      <section className="panel">
        <h2>Tahmin başarısı</h2>
        <table className="stats">
          <thead><tr><th></th><th className="num">{names[0]}</th><th className="num">{names[1]}</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const a = raw(r.label, 0), b = raw(r.label, 1);
              const best = a === b ? -1 : (r.better === 'high' ? (a > b ? 0 : 1) : (a < b ? 0 : 1));
              return (
                <tr key={r.label}><td>{r.label}</td>
                  <td className={`num${best === 0 ? ' best' : ''}`}>{r.v(0)}</td>
                  <td className={`num${best === 1 ? ' best' : ''}`}>{r.v(1)}</td></tr>
              );
            })}
          </tbody>
        </table>
        <p className="hint">Sorular farklı birimlerde olduğu için ortalama hata, doğru cevaba oranla (yüzde) hesaplanır. Doğruluk = 100 − yüzde hata (en az 0).</p>
      </section>

      <section className="panel">
        <h2>Raund raund</h2>
        <ol className="rounds">
          {results.map((r) => (
            <li key={r.round} className="rrow">
              <div className="rq">
                <span className="rnum">{r.round}</span>
                <span>{r.question.text}</span>
              </div>
              <div className="rgrid">
                <div><span className="muted">Doğru</span><b className="nowrap">{formatNumber(r.question.answer, 4)} {r.question.unit}</b></div>
                {([0, 1] as const).map((p) => (
                  <div key={p} className={r.winner === p ? 'rw' : ''}>
                    <span className="muted">{names[p]}</span>
                    <b className="nowrap">{formatNumber(r.guesses[p].value, 4)}</b>
                    <small className="nowrap">fark {formatNumber(r.guesses[p].error, 4)} · %{formatNumber(accuracy(r.guesses[p], r.question.answer), 0)}</small>
                  </div>
                ))}
                <div><span className="muted">Puan</span><b className="nowrap">{r.points ? `${r.points[0]} - ${r.points[1]}` : (r.winner === null ? 'Berabere' : names[r.winner])}</b></div>
              </div>
              <a className="rsrc" href={r.question.sourceUrl} target="_blank" rel="noopener noreferrer">Kaynak: {r.question.sourceName}</a>
            </li>
          ))}
        </ol>
      </section>

      <div className="row center gap">
        <button className="btn primary big" onClick={onReplay}>{daily ? 'Günlük tabloya dön' : 'Yeniden oyna'}</button>
        <button className="btn ghost big" onClick={onNewSetup}>{daily ? 'Serbest oyuna geç' : 'Ayarları değiştir'}</button>
      </div>
    </div>
  );
}
