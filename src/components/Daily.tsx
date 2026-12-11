import { useEffect, useMemo, useState } from 'react';
import type { Question } from '../types';
import { CATEGORY_LABEL, DIFFICULTY_LABEL } from '../types';
import type { DailyRecord } from '../data/dailyStore';
import { playerDailyStats, streakOf } from '../data/dailyStore';
import { formatCountdown, formatDayTr, msUntilNextDay } from '../lib/daily';
import { drawCard, shareResult, copyResult, MARK, type ShareOutcome } from '../lib/share';

function useCountdown(): number {
  const [ms, setMs] = useState(() => msUntilNextDay());
  useEffect(() => { const t = setInterval(() => setMs(msUntilNextDay()), 1000); return () => clearInterval(t); }, []);
  return ms;
}

const OUTCOME_MSG: Record<ShareOutcome, string> = {
  shared: 'Paylaşıldı.',
  'shared-text': 'Sonuç metni paylaşıldı.',
  copied: 'Paylaşım desteklenmiyor; sonuç metni panoya kopyalandı. İstediğin yere yapıştırabilirsin.',
  cancelled: 'Paylaşım iptal edildi.',
  failed: 'Paylaşılamadı ve panoya kopyalanamadı. Aşağıdaki metni seçip elle kopyala.',
};

/** Paylaşılabilir sonuç kartı: oyuncu adları ve puanlar; cevaplar ve sorular yok. */
export function ShareCard({ rec }: { rec: DailyRecord }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const img = useMemo(() => { try { return drawCard(rec)?.toDataURL('image/png') || ''; } catch { return ''; } }, [rec]);
  const share = async () => { setBusy(true); const o = await shareResult(rec); setBusy(false); setMsg(OUTCOME_MSG[o]); };
  const copy = async () => { const ok = await copyResult(rec); setMsg(ok ? 'Sonuç metni panoya kopyalandı.' : OUTCOME_MSG.failed); };
  return (
    <section className="panel share" aria-label="Paylaşılabilir sonuç kartı">
      <div className="row between wrap"><h2>Sonuç kartı</h2><span className="muted small">Cevaplar ve sorular kartta yer almaz.</span></div>
      <div className="share-card" data-testid="share-card">
        <p className="kicker">Günün Futbol Meydan Okuması · {formatDayTr(rec.date, false)}</p>
        <div className="sc-score">
          <span className="p1 sc-name">{rec.names[0]}</span>
          <b>{rec.scores[0]} - {rec.scores[1]}</b>
          <span className="p2 sc-name">{rec.names[1]}</span>
        </div>
        <div className="sc-marks" aria-label="Raund puanları">
          <div><span className="p1">{rec.names[0]}</span> <span>{rec.marks.map((m) => MARK(m[0])).join(' ')}</span></div>
          <div><span className="p2">{rec.names[1]}</span> <span>{rec.marks.map((m) => MARK(m[1])).join(' ')}</span></div>
        </div>
        <p className="muted small">🎯 tam isabet (+2) · ✅ en yakın tahmin (+1) · ⬜ puan yok</p>
      </div>
      <div className="row center gap wrap">
        <button className="btn primary" onClick={share} disabled={busy}>Sonucu paylaş</button>
        <button className="btn ghost" onClick={copy}>Metni kopyala</button>
        {img && <a className="btn ghost" href={img} download={`meydan-okuma-${rec.date}.png`}>Görseli indir</a>}
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
    </section>
  );
}

export function DailyScreen({ today, questions, records, initialNames, onStart }: {
  today: string; questions: Question[]; records: DailyRecord[]; initialNames: [string, string];
  onStart: (names: [string, string]) => void;
}) {
  const [n1, setN1] = useState(initialNames[0]);
  const [n2, setN2] = useState(initialNames[1]);
  const ms = useCountdown();
  const done = records.find((r) => r.date === today) || null;
  const streak = streakOf(records.map((r) => r.date), today);
  const players = playerDailyStats(records, today);
  const name1 = n1.trim() || 'Oyuncu 1';
  const name2 = n2.trim() || 'Oyuncu 2';
  const same = name1.toLocaleLowerCase('tr') === name2.toLocaleLowerCase('tr');
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!same && !done) onStart([name1, name2]); };

  return (
    <div className="daily">
      <section className="panel daily-hero">
        <p className="kicker">{formatDayTr(today)}</p>
        <h1>Günün Futbol Meydan Okuması</h1>
        <p className="lede">Bugün herkes aynı 5 soruyu cevaplıyor: her kategoriden bir soru. Sorular her gece 00.00'da (Türkiye saati) yenilenir.</p>
        <div className="daily-meta">
          <div><span className="muted">Yeni sorulara</span><b className="mono" aria-live="off">{formatCountdown(ms)}</b></div>
          <div><span className="muted">Günlük seri</span><b>{streak.current} gün</b></div>
          <div><span className="muted">En uzun seri</span><b>{streak.best} gün</b></div>
        </div>
        <ul className="daily-cats" aria-label="Bugünün kategorileri">
          {questions.map((q, i) => (
            <li key={q.id}><span className="rnum">{i + 1}</span><span className={`badge cat-${q.category}`}>{CATEGORY_LABEL[q.category]}</span><span className={`badge diff diff-${q.difficulty}`}>{DIFFICULTY_LABEL[q.difficulty]}</span></li>
          ))}
        </ul>
      </section>

      {done ? (
        <>
          <section className="panel center-text">
            <h2>Bugünkü meydan okuma tamamlandı</h2>
            <p className="muted">Bu cihazda günün resmî sonucu kaydedildi. Yeni sorular {formatCountdown(ms)} sonra gelecek.</p>
          </section>
          <ShareCard rec={done} />
        </>
      ) : (
        <form className="panel setup" onSubmit={submit}>
          <div className="players">
            <div className="field"><label htmlFor="d1">1. oyuncu</label><input id="d1" className="p1" value={n1} maxLength={18} onChange={(e) => setN1(e.target.value)} placeholder="Oyuncu 1" /></div>
            <span className="vs" aria-hidden="true">VS</span>
            <div className="field"><label htmlFor="d2">2. oyuncu</label><input id="d2" className="p2" value={n2} maxLength={18} onChange={(e) => setN2(e.target.value)} placeholder="Oyuncu 2" /></div>
          </div>
          {same && <p className="err">İki oyuncuya farklı isim ver.</p>}
          <p className="muted">Günün ilk tamamlanan oyunu bu cihazda resmî sonuç olarak kaydedilir. Oyunu yarıda bırakırsan sonuç kaydedilmez.</p>
          <div className="row center"><button className="btn primary big" type="submit" disabled={same}>Meydan okumayı başlat</button></div>
        </form>
      )}

      <section className="panel">
        <h2>Oyuncu tablosu</h2>
        {players.length === 0 ? <p className="muted">Henüz tamamlanmış bir günlük meydan okuma yok. İlk sonucu bugün yaz!</p> : (
          <div className="table-wrap">
            <table className="stats daily-table">
              <thead><tr><th>Oyuncu</th><th className="num">Oyun</th><th className="num">Galibiyet</th><th className="num">Puan</th><th className="num">Seri</th><th className="num">Gal. serisi</th></tr></thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.name}><td>{p.name}</td><td className="num">{p.played}</td><td className="num">{p.wins}</td><td className="num">{p.points}</td>
                    <td className="num" title={`En uzun: ${p.bestPlayStreak}`}>{p.playStreak} gün</td><td className="num" title={`En uzun: ${p.bestWinStreak}`}>{p.winStreak}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">Seri: art arda günlerde oynanan günlük meydan okuma sayısı. Galibiyet serisi: art arda günlerde üst üste kazanılan günler. Sonuçlar yalnızca bu cihazda saklanır; küresel bir sıralama yoktur. Skorunu arkadaşlarınla paylaşarak karşılaştırabilirsin.</p>
      </section>

      {records.length > 0 && (
        <section className="panel">
          <h2>Günlük sonuçlar</h2>
          <ul className="history">
            {records.slice(0, 10).map((h) => (
              <li key={h.date}>
                <span className="h-date">{formatDayTr(h.date, false)}</span>
                <span className={h.winner === 0 ? 'h-win' : ''}>{h.names[0]}</span>
                <span className="h-score">{h.scores[0]} - {h.scores[1]}</span>
                <span className={h.winner === 1 ? 'h-win' : ''}>{h.names[1]}</span>
                <span className="muted h-rounds">{h.winner === null ? 'Berabere' : 'Galibiyet'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
