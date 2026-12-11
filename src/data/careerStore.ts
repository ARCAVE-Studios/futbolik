/**
 * Kariyer Yolu kayıtları (bu cihaz). Anahtar: fsg.career.v1
 * - games: 10 futbolculuk oyunların sonuçları (kişisel rekor için)
 * - daily: Günün Kariyer Yolu sonuçları (gün başına tek resmî sonuç)
 * - recent: son oyunlarda gelen futbolcular (tekrarı azaltmak için)
 */
import type { CareerLevel, Mark } from '../lib/career';

const KEY = 'fsg.career.v1';
const GAMES_KEPT = 100;
const RECENT_KEPT = 150;
const DAILY_KEPT = 400;

export interface CareerGameRec { id: string; level: CareerLevel; score: number; correct: number; at: string }
export interface CareerDailyRec { date: string; qid: string; foundAt: number | null; total: number; marks: Mark[]; at: string }
export interface CareerStore { v: 1; level: CareerLevel; recent: string[]; games: CareerGameRec[]; daily: CareerDailyRec[] }

const EMPTY = (): CareerStore => ({ v: 1, level: 'mixed', recent: [], games: [], daily: [] });

export function loadCareer(): CareerStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && Array.isArray(s.games) && Array.isArray(s.recent) && Array.isArray(s.daily)) return { ...EMPTY(), ...s };
  } catch { /* yoksay */ }
  return EMPTY();
}

function save(s: CareerStore): CareerStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export const setLevel = (level: CareerLevel) => save({ ...loadCareer(), level });

export function markSeen(ids: string[]): CareerStore {
  const s = loadCareer();
  const recent = [...ids, ...s.recent.filter((x) => !ids.includes(x))].slice(0, RECENT_KEPT);
  return save({ ...s, recent });
}

export const bestScore = (games: CareerGameRec[]) => games.reduce((m, g) => Math.max(m, g.score), 0);

export function recordGame(rec: CareerGameRec): { store: CareerStore; prevBest: number; newRecord: boolean } {
  const s = loadCareer();
  const prevBest = bestScore(s.games);
  const store = save({ ...s, games: [rec, ...s.games].slice(0, GAMES_KEPT) });
  return { store, prevBest, newRecord: s.games.length > 0 && rec.score > prevBest };
}

/** Günün sonucunu kaydeder; o gün için zaten sonuç varsa değiştirmez. */
export function recordDaily(rec: CareerDailyRec): { store: CareerStore; official: boolean } {
  const s = loadCareer();
  if (s.daily.some((d) => d.date === rec.date)) return { store: s, official: false };
  return { store: save({ ...s, daily: [rec, ...s.daily].slice(0, DAILY_KEPT) }), official: true };
}

/** Günlük istatistik: oynanan, bilinen, art arda bilinen gün serisi (bugün ya da dün biten). */
export function dailyStats(daily: CareerDailyRec[], today: string, prevDay: (k: string) => string) {
  const by = new Map(daily.map((d) => [d.date, d]));
  const won = daily.filter((d) => d.foundAt !== null).length;
  let streak = 0;
  let k = by.has(today) ? today : prevDay(today);
  while (by.get(k)?.foundAt != null) { streak++; k = prevDay(k); }
  const dist = Array.from({ length: 8 }, (_, i) => daily.filter((d) => d.foundAt === i).length);
  return { played: daily.length, won, streak, dist };
}
