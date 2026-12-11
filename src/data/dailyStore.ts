import { addDays } from '../lib/daily';

/** Günlük meydan okuma sonuçları yalnızca bu cihazda (localStorage) saklanır. */
export const D_KEY = 'fsg.daily.v1';

export interface DailyRecord {
  date: string; // İstanbul günü, YYYY-MM-DD
  names: [string, string];
  scores: [number, number];
  winner: 0 | 1 | null;
  /** Raund raund puanlar (ör. [[2,0],[1,0],[0,0]...]); cevap içermez. */
  marks: [number, number][];
  completedAt: string;
}

export function loadDaily(): DailyRecord[] {
  try {
    const v = JSON.parse(localStorage.getItem(D_KEY) || '[]');
    return Array.isArray(v) ? (v as DailyRecord[]).sort((a, b) => (a.date < b.date ? 1 : -1)) : [];
  } catch { return []; }
}

/** Günün ilk tamamlanan oyunu resmî sonuçtur; aynı gün için ikinci kayıt yazılmaz. */
export function saveDaily(rec: DailyRecord): DailyRecord[] {
  const all = loadDaily();
  if (all.some((r) => r.date === rec.date)) return all;
  const next = [rec, ...all].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 400);
  try { localStorage.setItem(D_KEY, JSON.stringify(next)); } catch { /* yoksay */ }
  return next;
}

export function clearDaily(): void { try { localStorage.removeItem(D_KEY); } catch { /* yoksay */ } }

const norm = (s: string) => s.trim().toLocaleLowerCase('tr');

/** Art arda günlerden oluşan seri. Bugün henüz oynanmadıysa seri dünden itibaren sayılır (bozulmamış sayılır). */
export function streakOf(dates: string[], today: string): { current: number; best: number } {
  const set = new Set(dates);
  let start = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(start)) { current++; start = addDays(start, -1); }
  const sorted = Array.from(set).sort();
  let best = 0, run = 0, prev = '';
  for (const d of sorted) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { current, best };
}

export interface PlayerDaily { name: string; played: number; wins: number; draws: number; losses: number; points: number; playStreak: number; bestPlayStreak: number; winStreak: number; bestWinStreak: number }

/** Oyuncu adına göre (büyük/küçük harf duyarsız) günlük istatistikler. */
export function playerDailyStats(records: DailyRecord[], today: string): PlayerDaily[] {
  const map = new Map<string, { name: string; recs: { date: string; res: 'W' | 'D' | 'L'; pts: number }[] }>();
  for (const r of records) {
    ([0, 1] as const).forEach((p) => {
      const k = norm(r.names[p]);
      if (!map.has(k)) map.set(k, { name: r.names[p], recs: [] });
      map.get(k)!.recs.push({ date: r.date, res: r.winner === null ? 'D' : r.winner === p ? 'W' : 'L', pts: r.scores[p] });
    });
  }
  const out: PlayerDaily[] = [];
  for (const { name, recs } of map.values()) {
    recs.sort((a, b) => (a.date < b.date ? -1 : 1));
    const ps = streakOf(recs.map((x) => x.date), today);
    // Galibiyet serisi: art arda günlerde üst üste kazanılan günlük maçlar.
    let best = 0, run = 0, prev = '';
    for (const x of recs) {
      const consecutive = prev && addDays(prev, 1) === x.date;
      run = x.res === 'W' ? (consecutive ? run + 1 : 1) : 0;
      if (x.res !== 'W') run = 0;
      best = Math.max(best, run);
      prev = x.date;
    }
    const last = recs[recs.length - 1];
    const alive = last && (last.date === today || last.date === addDays(today, -1));
    out.push({
      name, played: recs.length,
      wins: recs.filter((x) => x.res === 'W').length, draws: recs.filter((x) => x.res === 'D').length, losses: recs.filter((x) => x.res === 'L').length,
      points: recs.reduce((s, x) => s + x.pts, 0),
      playStreak: ps.current, bestPlayStreak: ps.best, winStreak: alive ? run : 0, bestWinStreak: best,
    });
  }
  return out.sort((a, b) => b.wins - a.wins || b.points - a.points || a.name.localeCompare(b.name, 'tr'));
}
