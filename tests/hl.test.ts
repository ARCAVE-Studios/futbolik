import { describe, it, expect, beforeEach } from 'vitest';
class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import { ENTITY, STAT_SETS } from '../src/data/compare';
import { allPairs, pickHLQuestions, correctSide, difficultyOf, streaks, ratingOf, HL_ROUNDS } from '../src/lib/higherLower';
import { addHLRecord, loadHL, summarize, leaderboard } from '../src/data/hlStore';
import { hlShareText } from '../src/lib/hlShare';

function seeded(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

describe('veri bankası', () => {
  it('her giriş bilinen bir varlığa bağlı, değerler pozitif, set içinde varlık tekrarı yok', () => {
    for (const s of STAT_SETS) {
      expect(s.source.url).toMatch(/^https:\/\//);
      expect(s.source.asOf.length).toBeGreaterThan(3);
      expect(s.measure.length).toBeGreaterThan(20);
      const keys = s.entries.map((e) => e.e);
      expect(new Set(keys).size).toBe(keys.length);
      for (const e of s.entries) { expect(ENTITY.has(e.e), `${s.id}/${e.e}`).toBe(true); expect(e.v).toBeGreaterThan(0); }
    }
  });
  it('eşit değerli çiftler soru olmaz', () => {
    for (const q of allPairs()) expect(q.left.entry.v).not.toBe(q.right.entry.v);
  });
  it('zorluk oranına göre', () => {
    expect(difficultyOf(100, 50)).toBe('easy');
    expect(difficultyOf(100, 80)).toBe('medium');
    expect(difficultyOf(100, 95)).toBe('hard');
  });
});

describe('soru seçimi', () => {
  it('10 soru, tekrar eden çift/isim yok, karışık kategori, dengeli zorluk', () => {
    for (let s = 1; s <= 200; s++) {
      const qs = pickHLQuestions({ rnd: seeded(s) });
      expect(qs).toHaveLength(HL_ROUNDS);
      expect(new Set(qs.map((q) => q.id)).size).toBe(HL_ROUNDS);
      const ents = qs.flatMap((q) => [q.left.entity.key, q.right.entity.key]);
      expect(new Set(ents).size).toBe(ents.length);
      expect(new Set(qs.map((q) => q.set.id)).size).toBeGreaterThanOrEqual(5);
      const d = { easy: 0, medium: 0, hard: 0 } as Record<string, number>;
      qs.forEach((q) => d[q.difficulty]++);
      expect(d).toEqual({ easy: 3, medium: 4, hard: 3 });
      for (let i = 1; i < qs.length; i++) expect(qs[i].set.id).not.toBe(qs[i - 1].set.id);
    }
  });
  it('kategori filtresi uygulanır', () => {
    const qs = pickHLQuestions({ setIds: ['career-goals', 'ucl-goals'], rnd: seeded(7) });
    expect(qs).toHaveLength(10);
    expect(qs.every((q) => ['career-goals', 'ucl-goals'].includes(q.set.id))).toBe(true);
  });
  it('tek kategoriyle de 10 benzersiz çift gelir', () => {
    for (const s of STAT_SETS) {
      if (allPairs([s]).length < 10) continue;
      const qs = pickHLQuestions({ setIds: [s.id], rnd: seeded(3) });
      expect(qs).toHaveLength(10);
      expect(new Set(qs.map((q) => q.id)).size).toBe(10);
    }
  });
  it('son oyunda gelen çiftlerden kaçınır', () => {
    const a = pickHLQuestions({ rnd: seeded(11) });
    const b = pickHLQuestions({ rnd: seeded(12), avoid: a.map((q) => q.id) });
    expect(b.filter((q) => a.some((x) => x.id === q.id))).toHaveLength(0);
  });
  it('doğru taraf daha büyük değer', () => {
    for (const q of pickHLQuestions({ rnd: seeded(5) })) {
      const w = correctSide(q);
      expect(q[w].entry.v).toBeGreaterThan(q[w === 'left' ? 'right' : 'left'].entry.v);
    }
  });
});

describe('puan ve seri', () => {
  it('seri hesapları', () => {
    const r = [true, true, false, true, true, true, false, true].map((correct) => ({ correct }));
    expect(streaks(r)).toEqual({ current: 1, best: 3 });
    expect(streaks(Array(10).fill({ correct: true }))).toEqual({ current: 10, best: 10 });
  });
  it('değerlendirme', () => {
    expect(ratingOf(10).tier).toBe('perfect');
    expect(ratingOf(8).tier).toBe('great');
    expect(ratingOf(0).tier).toBe('low');
  });
});

describe('kayıt', () => {
  beforeEach(() => (globalThis as any).localStorage.clear());
  it('geçmiş, rekor ve son çiftler saklanır', () => {
    addHLRecord({ id: '1', date: '', name: 'Ali', correct: 7, total: 10, bestStreak: 4, sets: [], filtered: false }, ['a', 'b']);
    addHLRecord({ id: '2', date: '', name: 'Ali', correct: 10, total: 10, bestStreak: 10, sets: [], filtered: false }, ['c']);
    const s = loadHL();
    expect(s.history).toHaveLength(2);
    expect(s.recent.slice(0, 3)).toEqual(['c', 'a', 'b']);
    expect(summarize(s.history)).toMatchObject({ played: 2, best: 10, perfect: 1, bestStreak: 10 });
    expect(leaderboard(s.history)[0]).toMatchObject({ name: 'Ali', best: 10, played: 2 });
  });
  it('paylaşım metni', () => {
    const t = hlShareText({ name: 'Eyüp', correct: 8, total: 10, bestStreak: 5 });
    expect(t).toContain('FOOTBALL IQ');
    expect(t).toContain('HANGİSİ DAHA FAZLA?');
    expect(t).toContain('8/10 DOĞRU');
    expect(t).toContain('Arkadaşlarına meydan oku!');
  });
});
