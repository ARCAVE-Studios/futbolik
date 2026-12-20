import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, SHOWCASE_MAX, emptyStore, reduceAch, toggleShowcase } from '../src/lib/achievements';

describe('başarım rozetleri', () => {
  it('kimlikler benzersiz', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
  it('HL serisi rozetleri sırayla açar, tekrar vermez', () => {
    let s = emptyStore();
    let r = reduceAch(s, { k: 'hl', streak: 12 });
    expect(r.fresh.map((a) => a.id).sort()).toEqual(['hl-10', 'hl-5']);
    s = r.store;
    r = reduceAch(s, { k: 'hl', streak: 12 });
    expect(r.fresh).toEqual([]);
  });
  it('ilk rozetler vitrine otomatik girer, en çok 3', () => {
    let s = emptyStore();
    s = reduceAch(s, { k: 'hl', streak: 25 }).store; // 3 rozet
    s = reduceAch(s, { k: 'cw', level: 1, stars: 3 }).store; // 4. rozet
    expect(s.showcase.length).toBe(SHOWCASE_MAX);
    expect(Object.keys(s.earned)).toContain('cw-1');
    expect(toggleShowcase(s, 'cw-1').showcase).not.toContain('cw-1'); // dolu
    const off = toggleShowcase(s, 'hl-5');
    expect(toggleShowcase(off, 'cw-1').showcase).toContain('cw-1');
    expect(toggleShowcase(s, 'on-50')).toBe(s); // kazanılmamış
  });
  it('online galibiyet, mod çeşitliliği ve günlük', () => {
    let s = emptyStore();
    s = reduceAch(s, { k: 'online', mode: 'xox', result: 'win' }).store;
    expect(s.earned['on-1']).toBeTruthy();
    for (const m of ['hl', 'gf', 'kp', 'cw', 'tabu']) s = reduceAch(s, { k: 'local', mode: m }).store;
    expect(s.earned['modes-6']).toBeTruthy();
    s = reduceAch(s, { k: 'local', mode: 'daily', daily: '2026-12-20' }).store;
    s = reduceAch(s, { k: 'local', mode: 'daily', daily: '2026-12-20' }).store;
    expect(s.stats.dailyDays).toEqual(['2026-12-20']);
  });
  it('Gizemli Futbolcu: kusursuz oyun', () => {
    const r = reduceAch(emptyStore(), { k: 'gf', score: 34, max: 40, correct: 10, total: 10 });
    expect(r.fresh.map((a) => a.id).sort()).toEqual(['gf-30', 'gf-perfect']);
  });
});
