import { describe, expect, it } from 'vitest';
import { parseHLRows, parseMysteryRows } from '../src/lib/supabaseBoard';
import { buildBoard, topWithMe } from '../src/data/streakStore';
import { buildMysteryBoard } from '../src/data/mysteryStore';
import { toAuthUser } from '../src/contexts/AuthContext';

const today = '2026-12-11';

describe('Supabase liderlik tablosu', () => {
  it('sunucu satırlarını doğrulayarak profile çevirir', () => {
    const rows = parseHLRows([
      { user_id: 'u1', display_name: 'Ayşe Yılmaz', best: 12, best_at: '2026-12-10T10:00:00+00:00', last_score: 3, games: '4', total: 25,
        days: { '2026-12-11': { best: 7, at: '2026-12-11T08:00:00+00:00', games: 2, correct: 9 }, bad: { best: 1 } }, rank_all: 2, rank_week: 1, rank_day: null },
      { user_id: '', best: 99 },
      { user_id: 'u2', display_name: '', best: -5, games: 'x', rank_all: 0 },
      null,
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ key: 'u1', name: 'Ayşe Yılmaz', best: 12, games: 4, totalCorrect: 25, last: 3, ranks: { all: 2, week: 1 } });
    expect(Object.keys(rows[0].days)).toEqual(['2026-12-11']);
    expect(rows[0].bestAt).toBe('2026-12-10T10:00:00.000Z');
    expect(rows[1]).toMatchObject({ key: 'u2', name: 'Oyuncu', best: 0, games: 0, ranks: {} });
    expect(parseHLRows('nope')).toEqual([]);
  });

  it('Gizemli Futbolcu puanını 40 ile sınırlar', () => {
    const [p] = parseMysteryRows([{ user_id: 'u1', display_name: 'X', best: 55, games: 1, days: { '2026-12-11': { best: 70, at: 'bad', games: 1 } }, rank_all: 1 }]);
    expect(p.best).toBe(40);
    expect(p.days['2026-12-11']).toEqual({ best: 40, at: '', games: 1 });
  });

  it('sunucu sırası varsa tablo onu kullanır; ilk 20 + kendi satırı gösterilir', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ key: `u${i}`, name: `O${i}`, best: 100 - i, bestAt: `2026-12-01T00:00:${String(i).padStart(2, '0')}Z`, games: 1, totalCorrect: 1, days: {}, ranks: { all: i + 1 } }));
    many.push({ key: 'me', name: 'Ben', best: 1, bestAt: '2026-12-02T00:00:00Z', games: 1, totalCorrect: 1, days: {}, ranks: { all: 57 } });
    const rows = buildBoard(many, 'all', today);
    expect(rows.find((r) => r.key === 'me')!.rank).toBe(57);
    const shown = topWithMe(rows, 'me', 20);
    expect(shown).toHaveLength(21);
    expect(shown[20].key).toBe('me');
    expect(topWithMe(rows, null, 20)).toHaveLength(20);
    const m = buildMysteryBoard([{ key: 'a', name: 'A', best: 10, bestAt: 'x', games: 1, days: { [today]: { best: 10, at: 'x', games: 1 } }, ranks: { day: 4 } }], 'day', today);
    expect(m[0].rank).toBe(4);
  });

  it('Google kullanıcı bilgisinden ad ve resim alır, e-postayı kullanmaz', () => {
    const u = toAuthUser({ id: 'u1', email: 'a@b.c', user_metadata: { full_name: ' Ali Veli ', avatar_url: 'https://lh3.googleusercontent.com/x' } } as never);
    expect(u).toEqual({ id: 'u1', name: 'Ali Veli', avatarUrl: 'https://lh3.googleusercontent.com/x' });
    expect(toAuthUser({ id: 'u2', email: 'a@b.c', user_metadata: { avatar_url: 'javascript:x' } } as never)).toEqual({ id: 'u2', name: 'Oyuncu', avatarUrl: null });
    expect(toAuthUser(null)).toBeNull();
  });
});
