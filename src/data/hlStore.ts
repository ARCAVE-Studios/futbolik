/** "Hangisi Daha Fazla?" kayıtları: yüksek skor, oyun geçmişi, rozetler, son gelen çiftler. */
const KEY = 'fsg.hl.v1';

export interface HLRecord {
  id: string;
  date: string;
  name: string;
  correct: number;
  total: number;
  bestStreak: number;
  /** Bu oyunda karşılaşılan istatistik setleri (id). */
  sets: string[];
  /** Kategori filtresi kullanıldı mı (rastgele karışık = false). */
  filtered: boolean;
}

export interface HLStore {
  history: HLRecord[];
  /** Son oyunlarda gelen çift id'leri: yeni oyunda tercih edilmez. */
  recent: string[];
  name: string;
  /** Kategori seçimi: boş = rastgele karışık. */
  setIds: string[];
}

const EMPTY: HLStore = { history: [], recent: [], name: '', setIds: [] };

export function loadHL(): HLStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && Array.isArray(s.history)) return { ...EMPTY, ...s };
  } catch { /* yoksay */ }
  return { ...EMPTY, history: [], recent: [] };
}

function save(s: HLStore): HLStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export function savePrefs(name: string, setIds: string[]): HLStore {
  return save({ ...loadHL(), name, setIds });
}

/** Tamamlanan oyunu kaydeder; son 40 çifti "yakın zamanda soruldu" listesinde tutar. */
export function addHLRecord(rec: HLRecord, pairIds: string[]): HLStore {
  const s = loadHL();
  return save({ ...s, history: [rec, ...s.history].slice(0, 50), recent: [...pairIds, ...s.recent.filter((id) => !pairIds.includes(id))].slice(0, 40) });
}

export function clearHL(): HLStore {
  const s = loadHL();
  return save({ ...s, history: [], recent: [] });
}

export interface HLSummary { played: number; best: number; avg: number; perfect: number; bestStreak: number }
export function summarize(h: HLRecord[]): HLSummary {
  if (!h.length) return { played: 0, best: 0, avg: 0, perfect: 0, bestStreak: 0 };
  return {
    played: h.length,
    best: Math.max(...h.map((r) => r.correct)),
    avg: h.reduce((a, r) => a + r.correct, 0) / h.length,
    perfect: h.filter((r) => r.correct === r.total).length,
    bestStreak: Math.max(...h.map((r) => r.bestStreak)),
  };
}

/** Oyuncu adına göre en yüksek skorlar tablosu (her ad için en iyi sonucu). */
export function leaderboard(h: HLRecord[]): { name: string; best: number; played: number; bestStreak: number }[] {
  const m = new Map<string, { name: string; best: number; played: number; bestStreak: number }>();
  for (const r of h) {
    const k = r.name.toLocaleLowerCase('tr');
    const cur = m.get(k) || { name: r.name, best: 0, played: 0, bestStreak: 0 };
    cur.best = Math.max(cur.best, r.correct); cur.played++; cur.bestStreak = Math.max(cur.bestStreak, r.bestStreak);
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.best - a.best || b.bestStreak - a.bestStreak || b.played - a.played);
}
