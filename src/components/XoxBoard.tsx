/**
 * Futbol X-O-X online liderlik tablosu: online maç galibiyetleri (günlük / haftalık / tüm zamanlar).
 * Veri src/lib/xoxBoard.ts (Supabase, yalnızca web derlemesi). Aynı cihazdaki maçlar sayılmaz.
 */
import { useEffect, useMemo, useState } from 'react';
import { PlayerCell } from './Avatar';
import { SignInInline } from './Account';
import { useAuth } from '../contexts/AuthContext';
import { supabaseEnabled } from '../lib/supabase';
import { FILTER_LABEL, weekStart, type BoardFilter } from '../data/streakStore';
import { formatDayTr, istanbulDateKey } from '../lib/daily';
import { boardFor, fetchXoxBoard, winPct, type XoxBoardRow } from '../lib/xoxBoard';

const POLL_MS = 60_000;

function useXoxBoard() {
  const [rows, setRows] = useState<XoxBoardRow[]>([]);
  const [status, setStatus] = useState<'connecting' | 'ready' | 'error' | 'off'>(supabaseEnabled ? 'connecting' : 'off');
  useEffect(() => {
    if (!supabaseEnabled) return;
    let alive = true;
    let seq = 0;
    const load = async () => {
      const my = ++seq;
      try {
        const r = await fetchXoxBoard();
        if (!alive || my !== seq) return;
        if (r === null) { setStatus('off'); return; }
        setRows(r); setStatus('ready');
      } catch { if (alive && my === seq) setStatus((s) => (s === 'ready' ? s : 'error')); }
    };
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return { rows, status };
}

export function XoxBoard() {
  const { user } = useAuth();
  const { rows, status } = useXoxBoard();
  const [filter, setFilter] = useState<BoardFilter>('week');
  const today = istanbulDateKey();
  const meKey = user?.id ?? null;
  const list = useMemo(() => boardFor(rows, filter, meKey), [rows, filter, meKey]);

  return (
    <section className="panel sk-board" data-testid="xox-leaderboard">
      <div className="sk-board-head">
        <div><p className="kicker">Futbol X-O-X · Online</p><h2>Liderlik tablosu</h2></div>
      </div>
      <div className="seg sk-filter" role="radiogroup" aria-label="Zaman aralığı">
        {(['day', 'week', 'all'] as BoardFilter[]).map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} data-testid={`xox-lb-${f}`}>{FILTER_LABEL[f]}</button>
        ))}
      </div>
      <p className="hint">
        {filter === 'day' ? `Bugün (${formatDayTr(today, false)}, TSİ) kazanılan online maçlar.` : filter === 'week' ? `Bu hafta (Pazartesi ${formatDayTr(weekStart(today), false)}’ten bu yana) kazanılan online maçlar.` : 'Tüm zamanlarda kazanılan online maçlar.'}
        {' '}Sıralama galibiyet sayısına göredir; eşitlikte daha az mağlubiyeti olan önde. Rakip bul ve arkadaşınla oynanan maçlar sayılır, aynı cihazdaki maçlar sayılmaz. Hükmen kazanılan maç da galibiyettir.
      </p>
      {status === 'off' && <p className="notice warn">Online liderlik tablosu yalnızca futbolik’in web sürümünde çalışır.</p>}
      {status === 'error' && <p className="notice warn">Liderlik tablosuna şu an ulaşılamıyor. Sonra tekrar dene.</p>}
      {status === 'connecting' && <p className="muted">Liderlik tablosu yükleniyor…</p>}
      {status !== 'off' && !user && (
        <div className="notice lb-signin"><span>Online oynamak ve bu tabloya girmek için giriş yap.</span><SignInInline /></div>
      )}
      {status === 'ready' && (list.length === 0 ? (
        <p className="muted sk-empty">Bu dönemde henüz online maç yok. İlk galibiyeti sen al!</p>
      ) : (
        <div className="table-wrap">
          <table className="sk-lb xox-lb">
            <thead><tr><th className="num">Sıra</th><th>Oyuncu</th><th className="num">Galibiyet</th><th className="num" title="Galibiyet - Beraberlik - Mağlubiyet, galibiyet oranı">G-B-M</th></tr></thead>
            <tbody>
              {list.map((x) => {
                const pct = winPct(x.rec);
                return (
                  <tr key={x.key} className={`${x.rank <= 3 ? `top top${x.rank}` : ''}${x.key === meKey ? ' me' : ''}`} data-testid="xox-lb-row">
                    <td className="num"><span className="sk-rank">{x.rank}</span></td>
                    <td className="sk-pname"><PlayerCell name={x.name} avatar={x.avatar} team={x.team} look={x.look} online me={x.key === meKey} /></td>
                    <td className="num"><b className="sk-lbstreak">{x.rec.w}</b></td>
                    <td className="num nowrap">{x.rec.w}-{x.rec.d}-{x.rec.l}{pct !== null && <small className="xox-lb-pct">%{pct}</small>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
