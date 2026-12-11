import { describe, it, expect, beforeEach } from 'vitest';
class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import { StreakDeck, ENTITY_WINDOW, SET_WINDOW } from '../src/lib/streakDeck';
import { correctSide } from '../src/lib/higherLower';
import { STAT_SETS } from '../src/data/compare';
import { recordGame, loadStreak, buildBoard, rankFor, weekStart, summarizeProfile, playerKey, type StreakGame } from '../src/data/streakStore';
import { parseRow } from '../src/lib/onlineBoard';
import { streakShareText } from '../src/lib/hlShare';

function seeded(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const g = (player: string, streak: number, at: string, day: string, ranked = true): StreakGame => ({ id: at, player, pkey: playerKey(player), streak, at, day, ranked, ended: 'wrong' });

describe('sonsuz deste', () => {
  it('10 soru sınırı yok: 500 soru üretir, hiçbir çift tekrar etmez', () => {
    const d = new StreakDeck({ rnd: seeded(1) });
    const ids = Array.from({ length: 500 }, () => d.next().id);
    expect(new Set(ids).size).toBe(500);
    expect(d.cycle).toBe(0);
  });
  it('yakın sorularda aynı futbolcu/kulüp ve aynı set gelmez', () => {
    const d = new StreakDeck({ rnd: seeded(2) });
    const qs = Array.from({ length: 300 }, () => d.next());
    for (let i = 1; i < qs.length; i++) {
      const prevSets = qs.slice(Math.max(0, i - SET_WINDOW), i).map((q) => q.set.id);
      expect(prevSets).not.toContain(qs[i].set.id);
      const prevEnt = new Set(qs.slice(Math.max(0, i - ENTITY_WINDOW), i).flatMap((q) => [q.left.entity.key, q.right.entity.key]));
      expect(prevEnt.has(qs[i].left.entity.key) || prevEnt.has(qs[i].right.entity.key)).toBe(false);
    }
  });
  it('zorluk ve kategori dengeli: ilk 30 soruda 9 kolay / 12 orta / 9 zor, her grup 10', () => {
    const d = new StreakDeck({ rnd: seeded(3) });
    const qs = Array.from({ length: 30 }, () => d.next());
    const diff = (k: string) => qs.filter((q) => q.difficulty === k).length;
    expect([diff('easy'), diff('medium'), diff('hard')]).toEqual([9, 12, 9]);
    for (const grp of ['player', 'club', 'tournament']) expect(qs.filter((q) => q.set.group === grp).length).toBe(10);
  });
  it('iki taraf her zaman aynı set (aynı ölçüm ve kaynak); doğru taraf büyük değer', () => {
    const d = new StreakDeck({ rnd: seeded(4) });
    for (let i = 0; i < 200; i++) {
      const q = d.next();
      expect(q.set.entries.some((e) => e.e === q.left.entity.key && e.v === q.left.entry.v)).toBe(true);
      expect(q.set.entries.some((e) => e.e === q.right.entity.key && e.v === q.right.entry.v)).toBe(true);
      const w = correctSide(q);
      expect(q[w].entry.v).toBeGreaterThan(q[w === 'left' ? 'right' : 'left'].entry.v);
    }
  });
  it('önceki oyunlarda sorulanlardan kaçınır', () => {
    const a = new StreakDeck({ rnd: seeded(5) });
    const first = Array.from({ length: 40 }, () => a.next().id);
    const b = new StreakDeck({ rnd: seeded(6), avoid: first });
    const second = Array.from({ length: 40 }, () => b.next().id);
    expect(second.filter((id) => first.includes(id))).toHaveLength(0);
  });
  it('küçük havuz tükenince yeni tura geçer ve son sorulanları yine tekrarlamaz', () => {
    const d = new StreakDeck({ rnd: seeded(7), setIds: ['pl-points'] }); // 6 çift
    const ids = Array.from({ length: 6 }, () => d.next().id);
    expect(new Set(ids).size).toBe(6);
    const nxt = d.next().id;
    expect(d.cycle).toBe(1);
    expect(ids.slice(-3)).not.toContain(nxt);
  });
  it('tüm havuz kullanılabilir (STAT_SETS genişletilebilir)', () => {
    const d = new StreakDeck({});
    expect(d.pool.length).toBeGreaterThan(1000);
    expect(new Set(d.pool.map((q) => q.set.id)).size).toBe(STAT_SETS.length);
  });
});

describe('kayıt, rekor ve sıralama', () => {
  beforeEach(() => (globalThis as any).localStorage.clear());
  it('yanlış cevapta seri ve rekor kaydedilir; yeni oyunda rekor korunur', () => {
    let r = recordGame(g('Ali', 7, '2026-12-08T10:00:00Z', '2026-12-08'), ['x']);
    expect(r.newRecord).toBe(true);
    r = recordGame(g('Ali', 3, '2026-12-08T11:00:00Z', '2026-12-08'), ['y']);
    expect(r.newRecord).toBe(false);
    expect(r.prevBest).toBe(7);
    const p = loadStreak().players['ali'];
    expect(p).toMatchObject({ best: 7, last: 3, games: 2, totalCorrect: 10, bestAt: '2026-12-08T10:00:00Z' });
    expect(summarizeProfile(p, '2026-12-08').avg).toBe(5);
    r = recordGame(g('Ali', 12, '2026-12-09T09:00:00Z', '2026-12-09'), []);
    expect(r.newRecord).toBe(true);
    expect(loadStreak().players['ali'].badges['10']).toBe('2026-12-09T09:00:00Z');
    expect(loadStreak().players['ali'].badges['20']).toBeUndefined();
  });
  it('antrenman oyunu rekora ve tabloya işlenmez', () => {
    recordGame(g('Veli', 30, '2026-12-08T10:00:00Z', '2026-12-08', false), []);
    expect(loadStreak().players['veli']).toBeUndefined();
    expect(loadStreak().games).toHaveLength(1);
  });
  it('eşit seriler aynı sırayı alır; filtreler gün ve haftaya göre çalışır', () => {
    recordGame(g('A', 10, '2026-12-01T10:00:00Z', '2026-12-01'), []); // geçen hafta (Salı)
    recordGame(g('B', 8, '2026-12-07T10:00:00Z', '2026-12-07'), []); // bu hafta Pazartesi
    recordGame(g('C', 8, '2026-12-08T09:00:00Z', '2026-12-08'), []); // bugün
    recordGame(g('D', 5, '2026-12-08T10:00:00Z', '2026-12-08'), []);
    recordGame(g('A', 2, '2026-12-08T11:00:00Z', '2026-12-08'), []);
    const ps = Object.values(loadStreak().players);
    const all = buildBoard(ps, 'all', '2026-12-08');
    expect(all.map((r) => [r.name, r.streak, r.rank])).toEqual([['A', 10, 1], ['B', 8, 2], ['C', 8, 2], ['D', 5, 4]]);
    expect(all[0].games).toBe(2);
    const week = buildBoard(ps, 'week', '2026-12-08');
    expect(week.map((r) => [r.name, r.streak, r.rank])).toEqual([['B', 8, 1], ['C', 8, 1], ['D', 5, 3], ['A', 2, 4]]);
    const day = buildBoard(ps, 'day', '2026-12-08');
    expect(day.map((r) => r.name)).toEqual(['C', 'D', 'A']);
    expect(rankFor(all, 'd', 9)).toBe(2);
    expect(weekStart('2026-12-08')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
  });
  it('kayıtlar kalıcı (localStorage) ve aynı ad büyük/küçük harf duyarsız tek oyuncu', () => {
    recordGame(g('Eyüp', 4, '2026-12-08T10:00:00Z', '2026-12-08'), []);
    recordGame(g('EYÜP', 6, '2026-12-08T11:00:00Z', '2026-12-08'), []);
    const raw = JSON.parse((globalThis as any).localStorage.getItem('fsg.streak.v1'));
    expect(Object.keys(raw.players)).toEqual(['eyüp']);
    expect(raw.players['eyüp'].games).toBe(2);
  });
});

describe('çevrimiçi satır doğrulama ve paylaşım', () => {
  it('bozuk/kötü niyetli alanlar temizlenir', () => {
    expect(parseRow('u1', { name: '' })).toBeNull();
    const p = parseRow('u1', { name: '<b>x</b>'.repeat(5), best: -3, games: 'a', days: { 'bad': { best: 9 }, '2026-12-08': { best: 4.7, at: 'x', games: 1, correct: 4 } } })!;
    expect(p.name.length).toBeLessThanOrEqual(18);
    expect(p.best).toBe(0); expect(p.games).toBe(0);
    expect(Object.keys(p.days)).toEqual(['2026-12-08']);
    expect(p.days['2026-12-08'].best).toBe(4);
  });
  it('paylaşım metni', () => {
    const t = streakShareText({ name: 'Eyüp', streak: 24, best: 31, newRecord: false, rank: 2, rankScope: 'bu cihaz' });
    expect(t).toContain('24 DOĞRU');
    expect(t).toContain('Kişisel rekor: 31');
  });
});
