import type { Question, Category } from '../types';
import { CATEGORIES } from '../types';

/**
 * Günün Futbol Meydan Okuması: soru seçimi ve Europe/Istanbul tarih hesapları.
 * Seçim tamamen deterministiktir: aynı tarih + aynı yerleşik banka => her cihazda aynı 5 soru.
 * Sunucu yoktur; tutarlılık, herkesin aynı uygulama sürümündeki yerleşik bankayı kullanmasından gelir.
 */
export const DAILY_COUNT = 5;
export const DAILY_TZ = 'Europe/Istanbul';
/** Türkiye 2016'dan beri yıl boyu UTC+3 kullanır (yaz saati uygulaması yok). Intl yoksa yedek olarak kullanılır. */
const TR_OFFSET_MS = 3 * 3600 * 1000;
const DAY_MS = 86400000;
const EPOCH = Date.UTC(2026, 0, 1);
const SALT = 'fsg-daily-v2';

/** Verilen andaki İstanbul takvim günü, YYYY-MM-DD. */
export function istanbulDateKey(d: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: DAILY_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const y = get('year'), m = get('month'), day = get('day');
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch { /* yedeğe düş */ }
  return new Date(d.getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

function keyToUtc(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** 2026-01-01'den bu yana geçen gün sayısı (İstanbul günü). */
export function dayIndex(key: string): number {
  return Math.round((keyToUtc(key) - EPOCH) / DAY_MS);
}

export function addDays(key: string, n: number): string {
  return new Date(keyToUtc(key) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Bir sonraki İstanbul gece yarısına (00.00) kalan milisaniye. */
export function msUntilNextDay(now: Date = new Date()): number {
  const next = keyToUtc(addDays(istanbulDateKey(now), 1)) - TR_OFFSET_MS;
  return Math.max(0, next - now.getTime());
}

export function formatCountdown(ms: number): string {
  const s = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function formatDayTr(key: string, withWeekday = true): string {
  return new Date(keyToUtc(key)).toLocaleDateString('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', ...(withWeekday ? { weekday: 'long' } : {}) });
}

/** FNV-1a 32 bit. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32: küçük, deterministik PRNG. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(arr: T[], seed: number): T[] {
  const r = rng(seed);
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Günün 5 sorusu: her kategoriden bir soru.
 * Her kategori havuzu (kimliğe göre sıralı) sabit, karıştırılmış bir sırayla gün gün dolaşılır;
 * böylece herhangi bir ardışık gün aralığında bir soru, o kategorideki tüm sorular gelmeden tekrar etmez (~35-46 gün).
 */
export function dailyQuestions(key: string, pool: Question[], categories: Category[] = CATEGORIES): Question[] {
  const day = dayIndex(key);
  const picks: Question[] = [];
  for (const c of categories) {
    const list = pool.filter((q) => q.category === c).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (!list.length) continue;
    const n = list.length;
    const pos = ((day % n) + n) % n;
    const perm = seededShuffle(list, hashString(`${SALT}|${c}`));
    picks.push(perm[pos]);
  }
  return seededShuffle(picks, hashString(`${SALT}|order|${key}`)).slice(0, DAILY_COUNT);
}
