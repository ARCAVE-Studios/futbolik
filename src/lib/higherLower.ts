import type { Difficulty } from '../types';
import { ENTITY, STAT_SETS, type Entity, type StatEntry, type StatSet } from '../data/compare';

/** Bir "Hangisi Daha Fazla?" sorusu: aynı setten iki taraf. */
export interface HLQuestion {
  id: string; // "setId:a|b" (a<b alfabetik) – tekrar kontrolü için
  set: StatSet;
  left: { entity: Entity; entry: StatEntry };
  right: { entity: Entity; entry: StatEntry };
  difficulty: Difficulty;
}

export interface HLAnswer { q: HLQuestion; pick: 'left' | 'right'; correct: boolean }

export const HL_ROUNDS = 10;

/**
 * Zorluk, iki değerin birbirine yakınlığından otomatik hesaplanır:
 * küçük/büyük oranı < 0,70 → kolay; 0,70–0,88 → orta; > 0,88 → zor.
 */
export function difficultyOf(a: number, b: number): Difficulty {
  const r = Math.min(a, b) / Math.max(a, b);
  if (r < 0.7) return 'easy';
  if (r <= 0.88) return 'medium';
  return 'hard';
}

export function pairId(setId: string, a: string, b: string): string {
  return `${setId}:${[a, b].sort().join('|')}`;
}

/** Bir setteki tüm geçerli çiftler (eşit değerli çiftler hariç: her sorunun tek doğru cevabı olmalı). */
export function allPairs(sets: StatSet[] = STAT_SETS): HLQuestion[] {
  const out: HLQuestion[] = [];
  for (const set of sets) {
    for (let i = 0; i < set.entries.length; i++) {
      for (let j = i + 1; j < set.entries.length; j++) {
        const a = set.entries[i], b = set.entries[j];
        if (a.v === b.v || a.e === b.e) continue;
        const ea = ENTITY.get(a.e), eb = ENTITY.get(b.e);
        if (!ea || !eb) continue;
        out.push({ id: pairId(set.id, a.e, b.e), set, left: { entity: ea, entry: a }, right: { entity: eb, entry: b }, difficulty: difficultyOf(a.v, b.v) });
      }
    }
  }
  return out;
}

export function correctSide(q: HLQuestion): 'left' | 'right' {
  return q.left.entry.v > q.right.entry.v ? 'left' : 'right';
}

type Rng = () => number;
function shuffle<T>(arr: T[], rnd: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 10 soruda dengeli zorluk hedefi: 3 kolay, 4 orta, 3 zor. */
export function difficultyPlan(n: number): Difficulty[] {
  const easy = Math.round(n * 0.3), hard = Math.round(n * 0.3);
  return [...Array(easy).fill('easy'), ...Array(n - easy - hard).fill('medium'), ...Array(hard).fill('hard')] as Difficulty[];
}

export interface PickOptions { setIds?: string[]; n?: number; avoid?: string[]; rnd?: Rng }

/**
 * Bir oyunluk soru listesi seçer.
 * Kurallar (öncelik sırasıyla, gerektiğinde gevşetilir):
 *  1. Aynı çift bir oyunda iki kez gelmez (asla gevşetilmez).
 *  2. Aynı futbolcu/kulüp/turnuva bir oyunda en fazla bir kez görünür.
 *  3. Bir istatistik setinden en fazla ⌈n / set sayısı⌉ (en az 2) soru gelir → kategoriler karışık olur.
 *  4. Son oyunlarda gelen çiftler (avoid) tercih edilmez.
 *  5. Zorluk dağılımı kolay/orta/zor için dengelenir; eksik kalan zorluk yakın seviyeden tamamlanır.
 * Taraflar (sol/sağ) rastgele yerleştirilir ve sorular karıştırılarak sıralanır.
 */
export function pickHLQuestions(opts: PickOptions = {}): HLQuestion[] {
  const n = opts.n ?? HL_ROUNDS;
  const rnd = opts.rnd ?? Math.random;
  const sets = opts.setIds && opts.setIds.length ? STAT_SETS.filter((s) => opts.setIds!.includes(s.id)) : STAT_SETS;
  const pool = shuffle(allPairs(sets), rnd);
  const avoid = new Set(opts.avoid ?? []);
  const plan = difficultyPlan(n);

  // Gevşetme seviyeleri: [varlık tekrarına izin, set sınırı, son oyunlardan kaçın, zorluk zorunlu]
  const levels: [number, number, boolean, boolean][] = [
    [1, Math.max(2, Math.ceil(n / sets.length)), true, true],
    [1, Math.max(2, Math.ceil(n / sets.length)), false, true],
    [1, Math.max(2, Math.ceil(n / sets.length)), false, false],
    [1, n, false, false],
    [2, n, false, false],
    [n, n, false, false],
  ];

  const chosen: HLQuestion[] = [];
  const usedPair = new Set<string>();
  const entityUse = new Map<string, number>();
  const setUse = new Map<string, number>();
  const diffNeed = new Map<Difficulty, number>();
  for (const d of plan) diffNeed.set(d, (diffNeed.get(d) || 0) + 1);

  const take = (q: HLQuestion) => {
    chosen.push(q); usedPair.add(q.id);
    for (const k of [q.left.entity.key, q.right.entity.key]) entityUse.set(k, (entityUse.get(k) || 0) + 1);
    setUse.set(q.set.id, (setUse.get(q.set.id) || 0) + 1);
    diffNeed.set(q.difficulty, (diffNeed.get(q.difficulty) || 0) - 1);
  };

  for (const [maxEnt, maxSet, avoidRecent, strictDiff] of levels) {
    let progress = true;
    while (chosen.length < n && progress) {
      progress = false;
      for (const q of pool) {
        if (chosen.length >= n) break;
        if (usedPair.has(q.id)) continue;
        if ((entityUse.get(q.left.entity.key) || 0) >= maxEnt || (entityUse.get(q.right.entity.key) || 0) >= maxEnt) continue;
        if ((setUse.get(q.set.id) || 0) >= maxSet) continue;
        if (avoidRecent && avoid.has(q.id)) continue;
        if (strictDiff && (diffNeed.get(q.difficulty) || 0) <= 0) continue;
        take(q); progress = true;
      }
    }
    if (chosen.length >= n) break;
  }

  // Sırayı karıştır, ama aynı set art arda gelmesin (mümkünse); tarafları rastgele çevir.
  const ordered = spreadBySet(shuffle(chosen, rnd));
  return ordered.map((q) => (rnd() < 0.5 ? q : { ...q, left: q.right, right: q.left }));
}

/** Aynı istatistik seti art arda gelmesin: her adımda (bir öncekinden farklı) en çok sorusu kalan setten al. */
function spreadBySet(qs: HLQuestion[]): HLQuestion[] {
  const groups = new Map<string, HLQuestion[]>();
  for (const q of qs) groups.set(q.set.id, [...(groups.get(q.set.id) || []), q]);
  const out: HLQuestion[] = [];
  let prev = '';
  while (out.length < qs.length) {
    let best = '', size = 0;
    for (const [id, list] of groups) if (id !== prev && list.length > size) { best = id; size = list.length; }
    if (!best) best = prev; // yalnızca tek set kaldıysa kaçınılmaz
    out.push(groups.get(best)!.shift()!);
    if (!groups.get(best)!.length) groups.delete(best);
    prev = best;
  }
  return out;
}

/** Seri hesapları. */
export function streaks(answers: Pick<HLAnswer, 'correct'>[]): { current: number; best: number } {
  let current = 0, best = 0;
  for (const a of answers) { current = a.correct ? current + 1 : 0; best = Math.max(best, current); }
  return { current, best };
}

export interface Rating { title: string; text: string; tier: 'perfect' | 'great' | 'good' | 'ok' | 'low' }
export function ratingOf(correct: number, total: number = HL_ROUNDS): Rating {
  const r = total ? correct / total : 0;
  if (correct === total && total > 0) return { tier: 'perfect', title: 'Futbol Dehası', text: 'Kusursuz! Bütün karşılaştırmaları doğru bildin.' };
  if (r >= 0.8) return { tier: 'great', title: 'İstatistik Uzmanı', text: 'Rakamlara çok hâkimsin; kusursuz skora çok yakındın.' };
  if (r >= 0.6) return { tier: 'good', title: 'Taktik Tahtası', text: 'İyi bir futbol kültürün var. Birkaç zor soruda takıldın.' };
  if (r >= 0.4) return { tier: 'ok', title: 'Tribün Analisti', text: 'Fena değil. Kaynakları inceleyip tekrar dene!' };
  return { tier: 'low', title: 'Isınma Turu', text: 'Rakamlar bazen sezgiyi yanıltır. Yeni bir oyunla rövanş al!' };
}

/** Yıldız seri mesajı (seri göstergesi). */
export function streakLabel(n: number): string | null {
  if (n >= 10) return 'KUSURSUZ SERİ!';
  if (n >= 7) return `${n}'de ${n}! Durdurulamıyorsun`;
  if (n >= 5) return 'Alev aldın!';
  if (n >= 3) return 'Seri başladı';
  return null;
}
