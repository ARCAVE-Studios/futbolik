/**
 * Çengel Bulmaca kayıtları (bu cihaz). Anahtar: fsg.cengel.v1
 * - done: tamamlanan seviyeler (yıldız, kullanılan harf ipucu, süre)
 * - cur: yarım kalan bulmaca (imzası tutmazsa, yani bulmaca değiştiyse yok sayılır)
 */
import { MAX_LEVEL } from '../lib/crossword';

const KEY = 'fsg.cengel.v1';

export interface CwLevelRec { stars: 1 | 2 | 3; hints: number; ms: number; at: string }
export interface CwProgress {
  level: number; sig: string; entries: string[]; revealed: number[]; hints: number; ms: number;
  /** Harf Aç jokeriyle açılan kutular (revealed içinde de yer alır; ipucu sayılmaz) */
  jokered?: number[];
}
export interface CwStore { v: 1; done: Record<number, CwLevelRec>; cur: CwProgress | null }

const EMPTY = (): CwStore => ({ v: 1, done: {}, cur: null });

export function loadCw(): CwStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && s.done && typeof s.done === 'object') return { ...EMPTY(), ...s };
  } catch { /* yoksay */ }
  return EMPTY();
}

function save(s: CwStore): CwStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

/** Açık olan en yüksek seviye: tamamlanan en yüksek seviyenin bir fazlası (en çok MAX_LEVEL) */
export function unlockedLevel(s: CwStore): number {
  return Math.min(MAX_LEVEL, Object.keys(s.done).reduce((m, k) => Math.max(m, +k), 0) + 1);
}

/** Tamamlanan seviyeler (eski sürümden kalan 60 üstü kayıtlar sayılmaz) */
export const doneLevels = (s: CwStore) => Object.keys(s.done).map(Number).filter((n) => n >= 1 && n <= MAX_LEVEL);

export const totalStars = (s: CwStore) => doneLevels(s).reduce((t, n) => t + s.done[n].stars, 0);

/** 60 seviyenin hepsi bitti mi */
export const allDone = (s: CwStore) => doneLevels(s).length >= MAX_LEVEL;

export function saveProgress(p: CwProgress | null): CwStore {
  return save({ ...loadCw(), cur: p });
}

/** Seviyeyi tamamlandı olarak yazar; önceki daha iyi sonuç (daha çok yıldız, eşitse daha kısa süre) korunur. */
export function recordLevel(level: number, rec: CwLevelRec): { store: CwStore; improved: boolean; first: boolean } {
  const s = loadCw();
  const prev = s.done[level];
  const better = !prev || rec.stars > prev.stars || (rec.stars === prev.stars && rec.ms < prev.ms);
  const done = better ? { ...s.done, [level]: rec } : s.done;
  const cur = s.cur && s.cur.level === level ? null : s.cur;
  return { store: save({ ...s, done, cur }), improved: !!prev && better, first: !prev };
}
