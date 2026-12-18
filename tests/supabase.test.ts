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
    const u = toAuthUser({ id: 'u1', email: 'a@b.c', user_metadata: { full_name: ' Ali Veli ', avatar_url: 'https://lh3.googleusercontent.com/x' }, app_metadata: {} } as never);
    expect(u).toMatchObject({ id: 'u1', name: 'Ali Veli', avatarUrl: 'https://lh3.googleusercontent.com/x' });
    expect(u!.needsNickname).toBe(false);
    // Google ile giris yapan (provider=google), nickname yok -> needsNickname true
    const g = toAuthUser({ id: 'u3', email: 'a@b.c', user_metadata: { full_name: 'Google User' }, app_metadata: { provider: 'google' } } as never);
    expect(g!.needsNickname).toBe(true);
    // Google ile giris yapan ama nickname'i var -> needsNickname false
    const g2 = toAuthUser({ id: 'u4', email: 'a@b.c', user_metadata: { full_name: 'Google User', nickname: 'FutbolKral' }, app_metadata: { provider: 'google' } } as never);
    expect(g2!.needsNickname).toBe(false);
    expect(g2!.name).toBe('FutbolKral');
    expect(toAuthUser({ id: 'u2', email: 'a@b.c', user_metadata: { avatar_url: 'javascript:x' }, app_metadata: {} } as never)).toMatchObject({ id: 'u2', name: 'Oyuncu', avatarUrl: null });
    expect(toAuthUser(null)).toBeNull();
  });

  it('checkNickname: gecerli ve gecersiz takma adlari', async () => {
    const { checkNickname } = await import('../src/contexts/AuthContext');
    expect(checkNickname('AB').error).toBeTruthy();         // too short
    expect(checkNickname('FutbolKral42').error).toBe('');    // valid
    expect(checkNickname('  Eyup  ').nick).toBe('Eyup');     // trimmed
    expect(checkNickname('A B C').error).toBe('');            // spaces ok
    expect(checkNickname('@badname').error).toBeTruthy();     // special char
  });
});

describe('profil seçimleri (avatar + takım)', async () => {
  const { parseProfileChoices } = await import('../src/contexts/AuthContext');
  const { AVATARS, FAVORITE_GROUPS, FAVORITE_TEAM_COUNT, favoriteTeamName } = await import('../src/data/profileOptions');

  it('avatar kimlikleri benzersiz ve sunucu kuralına uygun; takımlar lig listesinden çözülür', () => {
    expect(new Set(AVATARS.map((a) => a.id)).size).toBe(AVATARS.length);
    for (const a of AVATARS) expect(a.id).toMatch(/^[a-z0-9-]{1,24}$/);
    const ids = FAVORITE_GROUPS.flatMap((g) => g.teams.map((t) => t.id));
    expect(ids.length).toBe(FAVORITE_TEAM_COUNT);
    expect(ids.length).toBe(34);
    for (const id of ids) expect(id).toMatch(/^Q[0-9]{1,12}$/);
    expect(favoriteTeamName('Q495299')).toBe('Galatasaray');
    expect(favoriteTeamName('Q11938')).toBe('PSV');
    expect(favoriteTeamName('Q19580')).toBeNull(); // listede olmayan takım
  });

  it('profil satırını doğrular', () => {
    expect(parseProfileChoices({ avatar_id: 'top', favorite_team: 'Q8682', onboarded_at: '2026-12-13T10:00:00Z' })).toEqual({ avatar: 'top', team: 'Q8682', onboarded: true });
    expect(parseProfileChoices({ avatar_id: 'yok', favorite_team: 'Q1', onboarded_at: null })).toEqual({ avatar: null, team: null, onboarded: false });
    expect(parseProfileChoices(null)).toBeNull();
  });

  it('tablo satırları avatar ve takımı taşır', () => {
    const [p] = parseHLRows([{ user_id: 'u1', display_name: 'A', best: 3, games: 1, avatar_id: 'alev', favorite_team: 'Q172567', rank_all: 1 }]);
    expect(p).toMatchObject({ avatar: 'alev', team: 'Q172567' });
    expect(buildBoard([p], 'all', today)[0]).toMatchObject({ avatar: 'alev', team: 'Q172567' });
    const [m] = parseMysteryRows([{ user_id: 'u2', display_name: 'B', best: 9, games: 1, avatar_id: 'x', favorite_team: 'Q7156' }]);
    expect(m).toMatchObject({ avatar: null, team: 'Q7156' });
    expect(buildMysteryBoard([m], 'all', today)[0]).toMatchObject({ avatar: null, team: 'Q7156' });
  });
});
